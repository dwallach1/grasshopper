#!/usr/bin/env python3
"""Phase 3. The live book is measured. New rules are ranked on train only.

  python3 stewards/quantanamo/research/phase3.py live
  python3 stewards/quantanamo/research/phase3.py search

search does not open events_holdout.parquet.
"""
from __future__ import annotations

import json
import sys
from datetime import date, timedelta
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
QNT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(QNT))
sys.path.insert(0, str(QNT / "data"))

import search  # noqa: E402
from vendors import company_tickers, earnings_frames, sp500, yahoo_daily  # noqa: E402

HOLDOUT = date(2025, 7, 1)
TRAIN_START = date(2019, 1, 1)
LOCK_SESSION = date(2026, 12, 16)
N_TRIALS = 8
BLOCKED = frozenset({"PLTR"})
TRIALS = (
    "eps_trend_drift",
    "rev_trend_drift",
    "near_high_10",
    "mom_12_1_pos",
    "reversal_21_neg",
    "sector_rs_pos",
    "spy_above_200",
    "spy_below_200",
)
CACHE = HERE / "cache"
PRICE_START = date(2018, 1, 1)
PRICE_END = date(2026, 12, 16)


def load_split(path: Path, *, holdout: bool) -> list[dict]:
    rows = pq.read_table(path).to_pylist()
    out = []
    for row in rows:
        if row.get("symbol") in BLOCKED:
            raise RuntimeError("PLTR is in the event table")
        pre = date.fromisoformat(row["pre_day"])
        if holdout and pre < HOLDOUT:
            raise RuntimeError("train row in the holdout file")
        if not holdout and pre >= HOLDOUT:
            raise RuntimeError("holdout row handed to the train search")
        if not holdout and pre < TRAIN_START:
            continue
        row["path"] = json.loads(row["path"]) if isinstance(row["path"], str) else row["path"]
        row["pre"] = pre
        out.append(row)
    out.sort(key=lambda row: (row["pre_day"], row["symbol"], row["accepted"]))
    return out


def _finish(entry: float, exit_px: float) -> float:
    gross = exit_px / entry - 1
    return gross - search.COST - search.COST * (exit_px / entry)


def _legs(event: dict) -> tuple[dict, list[dict]] | None:
    path = event["path"]
    if not path or path[0] is None or path[0].get("day") != event["pre_day"]:
        return None
    reaction = None
    later = []
    for bar in path[1:]:
        if bar is None:
            if reaction is None:
                return None
            break
        if reaction is None:
            if bar.get("day") != event["reaction_day"]:
                return None
            if any(bar.get(key) is None for key in ("open", "high", "low", "close")):
                return None
            reaction = bar
        else:
            if any(bar.get(key) is None for key in ("open", "high", "low", "close")):
                break
            later.append(bar)
    if reaction is None:
        return None
    return reaction, later


def live_exit(event: dict, fraction: float = 0.07) -> tuple[float, str, str] | None:
    """Owner's bundle. Missing run-up or a short beat history skips the trade."""
    if event.get("symbol") in BLOCKED or not event.get("beat6"):
        return None
    if event.get("runup") is None or float(event["runup"]) >= 0.05:
        return None
    legs = _legs(event)
    if legs is None:
        return None
    reaction, later = legs
    entry = float(event["pre_close"])
    yoy = event.get("yoy")
    if yoy is not None and float(yoy) > 0 and float(reaction["open"]) < entry:
        return _finish(entry, float(reaction["open"])), "red_open", reaction["day"]
    got = search._exit_ratchet(entry, [reaction, *later], 15, fraction)
    if got is None:
        return None
    return _finish(entry, got[0]), got[1], got[2]


def line_exit(event: dict, *, entry_px: float, bars: list[dict], hold: int) -> tuple[float, str, str] | None:
    got = search._exit_line(entry_px, bars, 0.07, hold)
    if got is None:
        return None
    return _finish(entry_px, got[0]), got[1], got[2]


def trial_exit(event: dict, rule: str) -> tuple[float, str, str] | None:
    if event.get("symbol") in BLOCKED:
        return None
    legs = _legs(event)
    if legs is None:
        return None
    reaction, later = legs
    if rule in {"eps_trend_drift", "rev_trend_drift"}:
        return line_exit(event, entry_px=float(reaction["close"]), bars=later, hold=10)
    return line_exit(event, entry_px=float(event["pre_close"]), bars=[reaction, *later], hold=10)


def trial_ok(event: dict, rule: str) -> bool:
    if rule == "eps_trend_drift":
        return event.get("_eps_q") is not None and event["_eps_q"] >= 0.8
    if rule == "rev_trend_drift":
        return event.get("_rev_q") is not None and event["_rev_q"] >= 0.8
    if rule == "near_high_10":
        return event.get("off_52w") is not None and float(event["off_52w"]) <= 0.10
    if rule == "mom_12_1_pos":
        return event.get("mom_12_1") is not None and float(event["mom_12_1"]) > 0
    if rule == "reversal_21_neg":
        return event.get("rev_21") is not None and float(event["rev_21"]) < 0
    if rule == "sector_rs_pos":
        return event.get("sector_rs") is not None and float(event["sector_rs"]) > 0
    if rule == "spy_above_200":
        return event.get("spy_above_200") is True
    if rule == "spy_below_200":
        return event.get("spy_above_200") is False
    raise KeyError(rule)


def book(events: list[dict], accept, exit_of) -> list[dict]:
    trades = []
    cash = search.NAV
    open_until: list[tuple[str, str]] = []
    by_week: dict[tuple, list] = {}
    for event in events:
        by_week.setdefault(search._week(event["pre"]), []).append(event)
    for week in sorted(by_week):
        start = min(row["pre_day"] for row in by_week[week])
        still = []
        for symbol, exit_day in open_until:
            if exit_day <= start:
                cash += search.LOT
            else:
                still.append((symbol, exit_day))
        open_until = still
        open_names = {symbol for symbol, _day in open_until}
        candidates = sorted(by_week[week], key=lambda row: row["symbol"])
        taken = 0
        for event in candidates:
            if taken >= search.MAX_WEEK or len(open_until) >= search.MAX_OPEN:
                break
            if event["symbol"] in open_names or not accept(event):
                continue
            result = exit_of(event)
            if result is None or cash < search.LOT:
                continue
            ret, why, exit_day = result
            cash -= search.LOT
            cash += search.LOT * ret
            open_until.append((event["symbol"], exit_day))
            open_names.add(event["symbol"])
            trades.append({
                "symbol": event["symbol"],
                "pre_day": event["pre_day"],
                "exit_day": exit_day,
                "return": ret,
                "why": why,
            })
            taken += 1
    return trades


def _percentile(past: list[float], value: float) -> float:
    less = sum(1 for item in past if item <= value)
    return less / len(past)


def _pit(events: list[dict], field: str, target: str) -> None:
    scored = [row for row in events if row.get(field) is not None]
    scored.sort(key=lambda row: row["pre_day"])
    for i, row in enumerate(scored):
        start = row["pre"] - timedelta(days=252)
        past = [float(other[field]) for other in scored[:i] if other["pre"] >= start]
        row[target] = _percentile(past, float(row[field])) if len(past) >= 30 else None


def _closes(symbols: list[str]) -> dict[str, dict[date, float]]:
    out = {}
    for symbol in symbols:
        if symbol in BLOCKED:
            continue
        rows = yahoo_daily(CACHE, symbol, PRICE_START, PRICE_END)
        out[symbol] = {}
        for row in rows:
            if row.get("close") is None:
                continue
            out[symbol][date.fromisoformat(row["day"])] = float(row["close"])
    return out


def _sessions(closes: dict[str, dict[date, float]]) -> list[date]:
    days = set()
    for series in closes.values():
        days.update(series)
    return sorted(days)


def _lookback(series: dict[date, float], sessions: list[date], index: dict[date, int], day: date, lag: int) -> float | None:
    pos = index.get(day)
    if pos is None or pos < lag:
        return None
    earlier = sessions[pos - lag]
    now = series.get(day)
    then = series.get(earlier)
    if now is None or then is None or then <= 0:
        return None
    return now / then - 1


def _trend_map(frames: list[dict]) -> dict[int, dict[str, float]]:
    grouped: dict[int, dict[str, float]] = {}
    for row in frames:
        grouped.setdefault(int(row["cik"]), {})
        grouped[int(row["cik"])].setdefault(row["end"], float(row["val"]))
    out = {}
    for cik, by_end in grouped.items():
        ordered = sorted(by_end)
        residual = {}
        for i, end in enumerate(ordered):
            prior = ordered[max(0, i - 4):i]
            if len(prior) < 4:
                continue
            avg = sum(by_end[item] for item in prior) / 4
            if abs(avg) < 1e-9:
                continue
            residual[end] = (by_end[end] - avg) / abs(avg)
        out[cik] = residual
    return out


def _match_end(residual: dict[str, float], filed: date) -> float | None:
    chosen = None
    chosen_end = None
    for end, value in residual.items():
        day = date.fromisoformat(end)
        if day <= filed and (filed - day).days <= 120 and (chosen_end is None or day > chosen_end):
            chosen = value
            chosen_end = day
    return chosen


def enrich(events: list[dict]) -> None:
    """Add train-search features. Missing stays missing. Does not read the holdout file."""
    symbols = sorted({row["symbol"] for row in events if row["symbol"] not in BLOCKED})
    if "SPY" not in symbols:
        symbols.append("SPY")
    closes = _closes(symbols)
    sessions = _sessions(closes)
    index = {day: i for i, day in enumerate(sessions)}
    sectors = {row["symbol"]: row.get("sector") for row in sp500(CACHE)}
    tickers = company_tickers(CACHE)
    eps_frames = []
    rev_frames = []
    for year in range(2018, 2027):
        for quarter in range(1, 5):
            eps_frames.extend(earnings_frames(CACHE, year, quarter))
            rev_frames.extend(_revenue_frames(year, quarter))
    eps = _trend_map(eps_frames)
    rev = _trend_map(rev_frames)
    ret60: dict[tuple[str, date], float] = {}
    for symbol, series in closes.items():
        if symbol == "SPY":
            continue
        for day in series:
            value = _lookback(series, sessions, index, day, 60)
            if value is not None:
                ret60[(symbol, day)] = value
    by_day_sector: dict[tuple[date, str], list[float]] = {}
    for (symbol, day), value in ret60.items():
        sector = sectors.get(symbol)
        if sector:
            by_day_sector.setdefault((day, sector), []).append(value)
    medians = {key: sorted(values)[len(values) // 2] for key, values in by_day_sector.items() if values}
    spy = closes.get("SPY", {})
    spy_avg: dict[date, float] = {}
    spy_days = [day for day in sessions if day in spy]
    window: list[float] = []
    for day in spy_days:
        window.append(spy[day])
        if len(window) > 200:
            window.pop(0)
        if len(window) == 200:
            spy_avg[day] = sum(window) / 200
    for event in events:
        symbol = event["symbol"]
        day = event["pre"]
        series = closes.get(symbol, {})
        event["mom_12_1"] = None
        pos = index.get(day)
        if pos is not None and pos >= 252 and day in series and sessions[pos - 21] in series and sessions[pos - 252] in series:
            near = series[sessions[pos - 21]]
            far = series[sessions[pos - 252]]
            if far > 0:
                event["mom_12_1"] = near / far - 1
        event["rev_21"] = _lookback(series, sessions, index, day, 21)
        event["sector_rs"] = None
        own = ret60.get((symbol, day))
        sector = event.get("sector") or sectors.get(symbol)
        if own is not None and sector and (day, sector) in medians:
            event["sector_rs"] = own - medians[(day, sector)]
        event["spy_above_200"] = None
        if day in spy and day in spy_avg and spy_avg[day] > 0:
            event["spy_above_200"] = spy[day] > spy_avg[day]
        cik = tickers.get(symbol)
        filed = date.fromisoformat(event["filed"])
        event["eps_trend"] = None if cik is None else _match_end(eps.get(cik, {}), filed)
        event["rev_trend"] = None if cik is None else _match_end(rev.get(cik, {}), filed)
    _pit(events, "eps_trend", "_eps_q")
    _pit(events, "rev_trend", "_rev_q")


def _revenue_frames(year: int, quarter: int) -> list[dict]:
    from http_cache import SEC_USER_AGENT, HttpError, fetch
    url = (
        "https://data.sec.gov/api/xbrl/frames/us-gaap/"
        "RevenueFromContractWithCustomerExcludingAssessedTax/USD/"
        f"CY{year}Q{quarter}.json"
    )
    try:
        body, prov = fetch(url, root=CACHE, headers={"User-Agent": SEC_USER_AGENT, "Accept": "application/json"}, min_interval=0.12)
    except HttpError as exc:
        if exc.status == 404:
            return []
        raise
    payload = json.loads(body)
    rows = []
    for item in payload.get("data") or []:
        if item.get("val") is None or item.get("end") is None or item.get("cik") is None:
            continue
        rows.append({"cik": int(item["cik"]), "end": item["end"], "val": item["val"], "fetched_at": prov["fetched_at"]})
    return rows


def run_live() -> dict:
    train = load_split(HERE / "events_train.parquet", holdout=False)
    hold = load_split(HERE / "events_holdout.parquet", holdout=True)
    out = {"note": "Owner bundle. Not used to choose a phase-3 rule.", "fractions": {}}
    for label, rows in (("train", train), ("holdout", hold)):
        out["fractions"][label] = {}
        for fraction in (0.06, 0.07, 0.08):
            trades = book(rows, lambda event: True, lambda event, fraction=fraction: live_exit(event, fraction))
            out["fractions"][label][f"{fraction:.2f}"] = search.summarize(trades)
    return out


def run_search() -> dict:
    if len(TRIALS) != N_TRIALS:
        raise RuntimeError("trial count drifted from PHASE3_PREREG.md")
    train = load_split(HERE / "events_train.parquet", holdout=False)
    enrich(train)
    report = {}
    for name in TRIALS:
        trades = book(train, lambda event, name=name: trial_ok(event, name), lambda event, name=name: trial_exit(event, name))
        report[name] = search.summarize(trades)
    ranked = sorted(
        (name for name, row in report.items() if row["n"] >= 40 and row["deflated_sharpe"] is not None),
        key=lambda name: (-report[name]["deflated_sharpe"], name),
    )
    nominees = []
    for rank, name in enumerate(ranked[:3], start=1):
        nominees.append({
            "rank": rank,
            "id": name,
            "entry": "reaction_close" if name.endswith("_drift") else "pre_close",
            "train": report[name],
        })
    return {
        "events": len(train),
        "n_trials": N_TRIALS,
        "holdout_used": False,
        "report": report,
        "nominees": nominees,
        "locked_on": "2026-12-15",
        "lock_session": LOCK_SESSION.isoformat(),
    }


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])[:1]
    if not command or command[0] not in {"live", "search"}:
        print(json.dumps({"error": "use live or search"}))
        return 1
    if command[0] == "live":
        payload = run_live()
        path = HERE / "phase3_live.json"
    else:
        payload = run_search()
        path = HERE / "phase3_train.json"
        (HERE / "phase3_nominees.json").write_text(json.dumps({
            "locked_on": payload["locked_on"],
            "lock_session": payload["lock_session"],
            "n_trials": payload["n_trials"],
            "holdout_used": False,
            "rules": payload["nominees"],
        }, indent=2, default=str))
    path.write_text(json.dumps(payload, indent=2, default=str))
    print(json.dumps(payload, indent=2, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
