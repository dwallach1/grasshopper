#!/usr/bin/env python3
"""Build the earnings event table from SEC and Yahoo. No Financial Datasets.

Writes events_train.parquet and events_holdout.parquet. A missing bar or a
missing year-ago EPS stays null. PLTR is not included.
"""
from __future__ import annotations

import json
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
QNT = HERE.parent
sys.path.insert(0, str(QNT))
sys.path.insert(0, str(QNT / "data"))

import pass_marks  # noqa: E402
from vendors import company_tickers, earnings_frames, extra_submissions, sp500, submissions, yahoo_daily  # noqa: E402

CACHE = HERE / "cache"
HOLDOUT = date(2025, 7, 1)
PRICE_START = date(2018, 1, 1)
PRICE_END = date(2026, 12, 16)
BLOCKED = frozenset({"PLTR"})


def sessions_between(start: date, end: date) -> list[date]:
    out = []
    cursor = start
    while cursor <= end:
        if pass_marks.session_close_at(cursor) is not None:
            out.append(cursor)
        cursor += timedelta(days=1)
    return out


def timing_of(acceptance: datetime) -> str:
    local = acceptance.astimezone(pass_marks.ET)
    close = pass_marks.session_close_at(local.date())
    if close is None:
        return "closed"
    if local.time() < time(9, 30):
        return "am"
    if local >= close:
        return "pm"
    return "rth"


def news_session(acceptance: datetime, sessions: list[date]) -> date | None:
    """First regular session whose open can trade this news."""
    local = acceptance.astimezone(pass_marks.ET)
    day = local.date()
    kind = timing_of(acceptance)
    if kind == "am":
        target = day
    elif kind == "rth":
        target = day
    else:
        target = day + timedelta(days=1)
    for session in sessions:
        if session >= target:
            return session
    return None


def prior_session(day: date, index: dict[date, int], sessions: list[date]) -> date | None:
    pos = index.get(day)
    if pos is None or pos == 0:
        return None
    return sessions[pos - 1]


def iter_8k(doc: dict):
    recent = (doc.get("filings") or {}).get("recent") or {}
    forms = recent.get("form") or []
    for i, form in enumerate(forms):
        if form != "8-K":
            continue
        items = str((recent.get("items") or [""])[i])
        if "2.02" not in items:
            continue
        filed = (recent.get("filingDate") or [None])[i]
        accepted = (recent.get("acceptanceDateTime") or [None])[i]
        if not filed or not accepted:
            continue
        yield filed, accepted


def parse_acceptance(value: str) -> datetime | None:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def quarterly_by_cik(frames: list[dict]) -> dict[int, list[dict]]:
    grouped: dict[int, dict[str, dict]] = {}
    for row in frames:
        cik = int(row["cik"])
        end = row["end"]
        # One value per period end. A later frame for the same end does not overwrite
        # an earlier calendar frame already stored; the first one kept is the one
        # whose frame label matches a single quarter.
        bucket = grouped.setdefault(cik, {})
        if end not in bucket:
            bucket[end] = row
    out = {}
    for cik, by_end in grouped.items():
        out[cik] = [by_end[end] for end in sorted(by_end)]
    return out


def attach_yoy(quarters: list[dict]) -> None:
    by_end = {date.fromisoformat(row["end"]): row for row in quarters}
    for row in quarters:
        end = date.fromisoformat(row["end"])
        prior = None
        for delta in range(350, 381):
            candidate = end - timedelta(days=delta)
            if candidate in by_end:
                prior = by_end[candidate]
                break
        if prior is None and len(quarters) >= 5:
            # Fall back to the quarter four positions earlier when the dates line up.
            idx = quarters.index(row)
            if idx >= 4:
                earlier = date.fromisoformat(quarters[idx - 4]["end"])
                if 300 <= (end - earlier).days <= 420:
                    prior = quarters[idx - 4]
        if prior is None or prior["val"] is None or abs(float(prior["val"])) < 1e-6:
            row["yoy"] = None
            continue
        row["yoy"] = (float(row["val"]) - float(prior["val"])) / abs(float(prior["val"]))


def beat_count(quarters: list[dict], before: date) -> tuple[int | None, int | None, bool]:
    prior = [row for row in quarters if date.fromisoformat(row["end"]) < before and row.get("yoy") is not None]
    last = prior[-6:]
    if len(last) < 6:
        return (None if not last else sum(1 for row in last if row["yoy"] > 0), len(last), False)
    beats = sum(1 for row in last if row["yoy"] > 0)
    return beats, 6, beats == 6


def match_quarter(quarters: list[dict], filed: date) -> dict | None:
    chosen = None
    for row in quarters:
        end = date.fromisoformat(row["end"])
        if end <= filed and (filed - end).days <= 120:
            chosen = row
    return chosen


def bars_by_day(rows: list[dict]) -> dict[date, dict]:
    out = {}
    for row in rows:
        try:
            day = date.fromisoformat(row["day"])
        except ValueError:
            continue
        out[day] = row
    return out


def window(bars: dict[date, dict], sessions: list[date], index: dict[date, int], anchor: date, back: int, forward: int) -> list[dict | None]:
    pos = index.get(anchor)
    if pos is None:
        return []
    start = max(0, pos - back)
    stop = min(len(sessions), pos + forward + 1)
    found = []
    for day in sessions[start:stop]:
        found.append(bars.get(day))
    return found


def feature_row(symbol: str, index_name: str, sector: str | None, acceptance: datetime, filed: date,
                quarters: list[dict], bars: dict[date, dict], sessions: list[date], index: dict[date, int],
                spy: dict[date, dict], fetched_at: str) -> dict | None:
    reaction = news_session(acceptance, sessions)
    if reaction is None:
        return None
    pre = prior_session(reaction, index, sessions)
    if pre is None or pre not in bars or reaction not in bars:
        return None
    pre_bar = bars[pre]
    reaction_bar = bars[reaction]
    if any(pre_bar.get(key) is None or reaction_bar.get(key) is None for key in ("open", "high", "low", "close")):
        return None
    quarter = match_quarter(quarters, filed)
    yoy = None if quarter is None else quarter.get("yoy")
    beats, compared, six = beat_count(quarters, filed)
    pos = index[pre]
    high = None
    start = max(0, pos - 251)
    highs = []
    for day in sessions[start:pos + 1]:
        bar = bars.get(day)
        if bar is None or bar.get("high") is None:
            continue
        highs.append(float(bar["high"]))
    if len(highs) >= 120:
        high = max(highs)
    off = None
    if high and high > 0:
        off = (high - float(pre_bar["close"])) / high
    earlier = sessions[pos - 1] if pos else None
    runup = None
    if earlier is not None and earlier in bars and bars[earlier].get("close"):
        base = float(bars[earlier]["close"])
        if base > 0:
            runup = float(pre_bar["close"]) / base - 1
    dollars = []
    for day in sessions[max(0, pos - 19):pos + 1]:
        bar = bars.get(day)
        if bar is None or bar.get("close") is None or bar.get("volume") is None:
            continue
        if float(bar["volume"]) > 0:
            dollars.append(float(bar["close"]) * float(bar["volume"]))
    adv = None
    if len(dollars) >= 10:
        dollars.sort()
        adv = dollars[len(dollars) // 2]
    spy_ret = None
    if pos >= 20 and sessions[pos] in spy and sessions[pos - 20] in spy:
        now_px = spy[sessions[pos]].get("close")
        then_px = spy[sessions[pos - 20]].get("close")
        if now_px and then_px and float(then_px) > 0:
            spy_ret = float(now_px) / float(then_px) - 1
    path = []
    for day in sessions[pos:pos + 22]:
        bar = bars.get(day)
        if bar is None:
            path.append(None)
        else:
            path.append({
                "day": day.isoformat(),
                "open": bar.get("open"),
                "high": bar.get("high"),
                "low": bar.get("low"),
                "close": bar.get("close"),
            })
    return {
        "symbol": symbol,
        "index_name": index_name,
        "sector": sector,
        "filed": filed.isoformat(),
        "accepted": acceptance.astimezone(timezone.utc).isoformat(),
        "timing": timing_of(acceptance),
        "pre_day": pre.isoformat(),
        "reaction_day": reaction.isoformat(),
        "pre_close": float(pre_bar["close"]),
        "reaction_open": float(reaction_bar["open"]),
        "reaction_high": float(reaction_bar["high"]),
        "reaction_low": float(reaction_bar["low"]),
        "reaction_close": float(reaction_bar["close"]),
        "yoy": yoy,
        "beats": beats,
        "compared": compared,
        "beat6": six,
        "off_52w": off,
        "runup": runup,
        "adv_dollar": adv,
        "spy_20": spy_ret,
        "path": json.dumps(path),
        "price_source": "yahoo_chart_1d",
        "eps_source": "sec_edgar_xbrl_frame",
        "event_source": "sec_edgar_8k_item_2_02",
        "fetched_at": fetched_at,
    }


def main() -> int:
    CACHE.mkdir(parents=True, exist_ok=True)
    tickers = company_tickers(CACHE)
    universe = [row for row in sp500(CACHE) if row["symbol"] not in BLOCKED and row["symbol"] in tickers]
    print(f"universe {len(universe)}", flush=True)
    frames = []
    for year in range(2018, 2027):
        for quarter in range(1, 5):
            rows = earnings_frames(CACHE, year, quarter)
            print(f"frame CY{year}Q{quarter} {len(rows)}", flush=True)
            frames.extend(rows)
    by_cik = quarterly_by_cik(frames)
    for quarters in by_cik.values():
        attach_yoy(quarters)
    sessions = sessions_between(PRICE_START, PRICE_END)
    index = {day: i for i, day in enumerate(sessions)}
    spy_rows = yahoo_daily(CACHE, "SPY", PRICE_START, PRICE_END)
    spy = bars_by_day(spy_rows)
    events = []
    for n, row in enumerate(universe, start=1):
        symbol = row["symbol"]
        cik = tickers[symbol]
        try:
            doc = submissions(CACHE, cik)
        except Exception as exc:
            print(f"submissions {symbol} {exc}", flush=True)
            continue
        recent_dates = ((doc.get("filings") or {}).get("recent") or {}).get("filingDate") or []
        if recent_dates and min(recent_dates) > "2019-01-01":
            for extra in (doc.get("filings") or {}).get("files") or []:
                if str(extra.get("filingTo") or "") >= "2019-01-01":
                    try:
                        more = extra_submissions(CACHE, cik, extra["name"])
                    except Exception as exc:
                        print(f"extra {symbol} {exc}", flush=True)
                        continue
                    # The extra file uses the same recent-shaped arrays at the top.
                    if "form" in more:
                        doc = {"filings": {"recent": more}}
                        break
        try:
            bars = bars_by_day(yahoo_daily(CACHE, symbol, PRICE_START, PRICE_END))
        except Exception as exc:
            print(f"yahoo {symbol} {exc}", flush=True)
            continue
        quarters = by_cik.get(cik, [])
        seen = set()
        for filed_text, accepted_text in iter_8k(doc):
            filed = date.fromisoformat(filed_text)
            if filed < date(2018, 6, 1) or filed > PRICE_END:
                continue
            acceptance = parse_acceptance(accepted_text)
            if acceptance is None:
                continue
            key = filed.isoformat()
            if key in seen:
                continue
            seen.add(key)
            event = feature_row(
                symbol, row["index"], row.get("sector"), acceptance, filed, quarters, bars,
                sessions, index, spy, row["fetched_at"],
            )
            if event is not None:
                events.append(event)
        if n % 25 == 0:
            print(f"built {n}/{len(universe)} events {len(events)}", flush=True)
    train = [row for row in events if date.fromisoformat(row["pre_day"]) < HOLDOUT and date.fromisoformat(row["pre_day"]) >= date(2019, 1, 1)]
    holdout = [row for row in events if date.fromisoformat(row["pre_day"]) >= HOLDOUT]
    write_parquet(HERE / "events_train.parquet", train)
    write_parquet(HERE / "events_holdout.parquet", holdout)
    print(json.dumps({"train": len(train), "holdout": len(holdout), "names": len({row['symbol'] for row in events})}))
    return 0


def write_parquet(path: Path, rows: list[dict]) -> None:
    if not rows:
        table = pa.table({"symbol": pa.array([], type=pa.string())})
        pq.write_table(table, path)
        return
    columns = {key: [row.get(key) for row in rows] for key in rows[0]}
    pq.write_table(pa.table(columns), path)


if __name__ == "__main__":
    sys.exit(main())
