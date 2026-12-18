#!/usr/bin/env python3
"""Build the daily events file that forward_track.py records.

  python3 stewards/quantanamo/build_forward_events.py --day 2026-12-16 --out day.json
  python3 stewards/quantanamo/build_forward_events.py --day 2026-12-16 --out day.json --bars robinhood_day.json
  python3 stewards/quantanamo/forward_track.py build --day 2026-12-16 --out day.json

The three locked phase-3 rules read earnings events: an 8-K item 2.02 on SEC EDGAR,
the same event source as research/build_dataset.py. Features are the phase-3 train
features (research/phase3.py enrich): EPS and revenue trend residuals from the SEC
XBRL frames, a point-in-time percentile over the prior 252 days of events, and the
60-session return minus the GICS sector median. Prices are real daily bars: saved
Robinhood get_equity_historicals (both the "bars" and the older "historicals" shape)
when --bars is given, otherwise Yahoo daily chart bars, the price source of the
study. Nothing is interpolated or invented. A missing bar stays missing.

The file holds every event whose pre_day or reaction_day is the record day, plus
every event behind an open paper buy in the journal so its exit can be checked.
No bar after the record day is written. A bar for the record day is written only
after that session has closed. PLTR is never included. This does not place an order.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, time as dtime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
for _p in (HERE, HERE / "data"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

import pass_marks  # noqa: E402
from http_cache import SEC_USER_AGENT  # noqa: E402
from vendors import company_tickers, earnings_frames, sp500, yahoo_daily  # noqa: E402

BLOCKED = frozenset({"PLTR"})
JOURNAL = HERE / "research" / "forward_journal.jsonl"
CACHE_ROOT = HERE / "research" / "cache" / "raw" / "forward"
ET = pass_marks.ET
HISTORY_DAYS = 252
HOLD_LOOKBACK_SESSIONS = 30
REVENUE_CONCEPT = "RevenueFromContractWithCustomerExcludingAssessedTax"


# ---------------------------------------------------------------- sessions

def is_session(day: date) -> bool:
    return pass_marks.session_close_at(day) is not None


def sessions_between(start: date, end: date) -> list[date]:
    out = []
    cursor = start
    while cursor <= end:
        if is_session(cursor):
            out.append(cursor)
        cursor += timedelta(days=1)
    return out


def session_closed(day: date, now: datetime) -> bool:
    close = pass_marks.session_close_at(day)
    return close is not None and now >= close


# ---------------------------------------------------------------- fetching

def _cache_path(root: Path, url: str) -> Path:
    digest = hashlib.sha256(url.encode()).hexdigest()
    return root / "http" / digest[:2] / f"{digest}.json.gz"


def fetch_json(url: str, root: Path, *, refresh: bool, headers: dict, min_interval: float = 0.12):
    """JSON body. refresh=True skips a saved body so a daily run sees new filings."""
    path = _cache_path(root, url)
    if path.exists() and not refresh:
        saved = json.loads(gzip.decompress(path.read_bytes()).decode())
        return json.loads(saved["body"])
    last = None
    for attempt in range(4):
        if min_interval:
            time.sleep(min_interval)
        request = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                body = response.read().decode("utf-8", errors="replace")
            break
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            last = exc
            if exc.code not in (429, 500, 502, 503, 504):
                raise
        except Exception as exc:  # network blip
            last = exc
        time.sleep(1.5 * (attempt + 1))
    else:
        raise RuntimeError(f"fetch failed {url}: {last}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps({
        "url": url, "fetched_at": datetime.now(timezone.utc).isoformat(), "body": body,
    }).encode()))
    return json.loads(body)


SEC_HEADERS = {"User-Agent": SEC_USER_AGENT, "Accept": "application/json"}


def submissions(cik: int, root: Path) -> dict:
    doc = fetch_json(f"https://data.sec.gov/submissions/CIK{cik:010d}.json", root, refresh=True, headers=SEC_HEADERS)
    return doc or {}


def revenue_frames(year: int, quarter: int, root: Path, *, refresh: bool) -> list[dict]:
    url = f"https://data.sec.gov/api/xbrl/frames/us-gaap/{REVENUE_CONCEPT}/USD/CY{year}Q{quarter}.json"
    payload = fetch_json(url, root, refresh=refresh, headers=SEC_HEADERS)
    rows = []
    for item in (payload or {}).get("data") or []:
        if item.get("val") is None or item.get("end") is None or item.get("cik") is None:
            continue
        rows.append({"cik": int(item["cik"]), "end": item["end"], "val": item["val"]})
    return rows


# ---------------------------------------------------------------- events

def timing_of(acceptance: datetime) -> str:
    local = acceptance.astimezone(ET)
    close = pass_marks.session_close_at(local.date())
    if close is None:
        return "closed"
    if local.time() < dtime(9, 30):
        return "am"
    if local >= close:
        return "pm"
    return "rth"


def news_session(acceptance: datetime, sessions: list[date]) -> date | None:
    local = acceptance.astimezone(ET)
    kind = timing_of(acceptance)
    target = local.date() if kind in ("am", "rth") else local.date() + timedelta(days=1)
    for session in sessions:
        if session >= target:
            return session
    return None


def iter_8k(doc: dict):
    recent = (doc.get("filings") or {}).get("recent") or {}
    forms = recent.get("form") or []
    items_all = recent.get("items") or []
    filed_all = recent.get("filingDate") or []
    accepted_all = recent.get("acceptanceDateTime") or []
    for i, form in enumerate(forms):
        if form != "8-K":
            continue
        items = str(items_all[i] if i < len(items_all) else "")
        if "2.02" not in items:
            continue
        filed = filed_all[i] if i < len(filed_all) else None
        accepted = accepted_all[i] if i < len(accepted_all) else None
        if not filed or not accepted:
            continue
        yield filed, accepted


def earnings_events(universe: list[dict], tickers: dict[str, int], docs: dict[int, dict],
                    sessions: list[date], filed_from: date) -> list[dict]:
    index = {day: i for i, day in enumerate(sessions)}
    events = []
    for row in universe:
        symbol = row["symbol"]
        if symbol in BLOCKED or symbol not in tickers:
            continue
        cik = tickers[symbol]
        seen = set()
        for filed_text, accepted_text in iter_8k(docs.get(cik) or {}):
            filed = date.fromisoformat(filed_text)
            if filed < filed_from or filed_text in seen:
                continue
            seen.add(filed_text)
            try:
                acceptance = datetime.fromisoformat(accepted_text.replace("Z", "+00:00"))
            except ValueError:
                continue
            if acceptance.tzinfo is None:
                acceptance = acceptance.replace(tzinfo=timezone.utc)
            reaction = news_session(acceptance, sessions)
            if reaction is None or index.get(reaction, 0) == 0:
                continue
            pre = sessions[index[reaction] - 1]
            events.append({
                "symbol": symbol,
                "cik": cik,
                "sector": row.get("sector"),
                "filed": filed.isoformat(),
                "accepted": acceptance.astimezone(timezone.utc).isoformat(),
                "timing": timing_of(acceptance),
                "pre_day": pre.isoformat(),
                "reaction_day": reaction.isoformat(),
            })
    events.sort(key=lambda e: (e["pre_day"], e["symbol"], e["accepted"]))
    return events


# ---------------------------------------------------------------- prices

def _num(value):
    if value is None or str(value).strip() == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def robinhood_bars(payload, symbol: str) -> dict[str, dict]:
    """Daily bars for one symbol from a saved get_equity_historicals response.

    Reads the current "bars" key first and falls back to the older "historicals".
    Accepts the raw response, a {"data": ...} wrapper, or a map of symbol to response.
    """
    want = symbol.upper()
    if isinstance(payload, dict) and want in {str(k).upper() for k in payload}:
        for key, value in payload.items():
            if str(key).upper() == want:
                return robinhood_bars(value, symbol)
    node = payload
    if isinstance(node, dict) and isinstance(node.get("data"), (dict, list)):
        node = node["data"]
    rows: list = []
    if isinstance(node, list):
        rows = node
    elif isinstance(node, dict):
        for key in ("results", "bars", "historicals"):
            if isinstance(node.get(key), list):
                rows = node[key]
                break
        if not rows and isinstance(node.get("bars"), dict):
            return robinhood_bars(node["bars"], symbol)
    flat = []
    for item in rows:
        if not isinstance(item, dict):
            continue
        named = str(item.get("symbol") or item.get("ticker") or "").upper()
        nested = item.get("bars")
        if not isinstance(nested, list):
            nested = item.get("historicals")
        if isinstance(nested, list):
            if named and named != want:
                continue
            flat.extend(r for r in nested if isinstance(r, dict))
        else:
            if named and named != want:
                continue
            flat.append(item)
    out: dict[str, dict] = {}
    for row in flat:
        if row.get("interpolated") is True or str(row.get("interpolated") or "").lower() == "true":
            continue
        stamp = row.get("begins_at") or row.get("time") or row.get("date")
        if not stamp:
            continue
        day = str(stamp)[:10]
        volume = row.get("volume")
        if volume is not None and str(volume).strip() != "" and (float(volume) <= 0):
            continue
        bar = {
            "day": day,
            "open": _num(row.get("open_price", row.get("open"))),
            "high": _num(row.get("high_price", row.get("high"))),
            "low": _num(row.get("low_price", row.get("low"))),
            "close": _num(row.get("close_price", row.get("close"))),
        }
        if bar["close"] is None:
            continue
        out[day] = bar
    return out


def yahoo_bars(symbol: str, start: date, end: date, root: Path) -> dict[str, dict]:
    rows = yahoo_daily(root, symbol, start, end + timedelta(days=1))
    out = {}
    for row in rows:
        close = _num(row.get("close"))
        if close is None:
            continue
        out[row["day"]] = {
            "day": row["day"],
            "open": _num(row.get("open")),
            "high": _num(row.get("high")),
            "low": _num(row.get("low")),
            "close": close,
        }
    return out


# ---------------------------------------------------------------- features (phase3.enrich)

def _lookback(series: dict[date, float], sessions: list[date], index: dict[date, int], day: date, lag: int):
    pos = index.get(day)
    if pos is None or pos < lag:
        return None
    now = series.get(day)
    then = series.get(sessions[pos - lag])
    if now is None or then is None or then <= 0:
        return None
    return now / then - 1


def trend_map(frames: list[dict]) -> dict[int, dict[str, float]]:
    grouped: dict[int, dict[str, float]] = {}
    for row in frames:
        grouped.setdefault(int(row["cik"]), {}).setdefault(row["end"], float(row["val"]))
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


def match_end(residual: dict[str, float], filed: date):
    chosen = None
    chosen_end = None
    for end, value in residual.items():
        day = date.fromisoformat(end)
        if day <= filed and (filed - day).days <= 120 and (chosen_end is None or day > chosen_end):
            chosen = value
            chosen_end = day
    return chosen


def pit_percentile(events: list[dict], field: str, target: str) -> None:
    scored = [row for row in events if row.get(field) is not None]
    scored.sort(key=lambda row: row["pre_day"])
    for i, row in enumerate(scored):
        start = date.fromisoformat(row["pre_day"]) - timedelta(days=HISTORY_DAYS)
        past = [float(other[field]) for other in scored[:i] if date.fromisoformat(other["pre_day"]) >= start]
        row[target] = (sum(1 for item in past if item <= float(row[field])) / len(past)) if len(past) >= 30 else None


def sector_rs(events: list[dict], closes: dict[str, dict[date, float]], sectors: dict[str, str | None]) -> None:
    days = set()
    for series in closes.values():
        days.update(series)
    sessions = sorted(days)
    index = {day: i for i, day in enumerate(sessions)}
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
    for event in events:
        symbol = event["symbol"]
        day = date.fromisoformat(event["pre_day"])
        event["sector_rs"] = None
        own = ret60.get((symbol, day))
        sector = event.get("sector") or sectors.get(symbol)
        if own is not None and sector and (day, sector) in medians:
            event["sector_rs"] = own - medians[(day, sector)]


# ---------------------------------------------------------------- journal

def read_journal(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def open_buy_keys(journal: list[dict]) -> set[tuple[str, str | None]]:
    def accepted(row):
        return row.get("accepted") or (row.get("meta") or {}).get("accepted")
    sold = {(r["rule_id"], r["symbol"], accepted(r)) for r in journal if r.get("action") == "sell"}
    out = set()
    for row in journal:
        if row.get("action") != "buy":
            continue
        key = (row["rule_id"], row["symbol"], accepted(row))
        if key not in sold:
            out.add((row["symbol"], accepted(row)))
    return out


# ---------------------------------------------------------------- build

def build(day: date, *, journal: Path = JOURNAL, bars_path: Path | None = None,
          now: datetime | None = None, cache_root: Path | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    if not is_session(day):
        raise RuntimeError(f"{day.isoformat()} is not an NYSE session")
    root = cache_root or (CACHE_ROOT / day.isoformat())
    root.mkdir(parents=True, exist_ok=True)
    notes: list[str] = []

    universe = [row for row in sp500(root) if row["symbol"] not in BLOCKED]
    tickers = {k: v for k, v in company_tickers(root).items() if k not in BLOCKED}
    sectors = {row["symbol"]: row.get("sector") for row in universe}

    docs = {}
    for row in universe:
        cik = tickers.get(row["symbol"])
        if cik is None or cik in docs:
            continue
        try:
            docs[cik] = submissions(cik, root)
        except Exception as exc:
            notes.append(f"submissions {row['symbol']}: {exc}")
            docs[cik] = {}

    filed_from = day - timedelta(days=HISTORY_DAYS + 200)
    sessions = sessions_between(filed_from - timedelta(days=10), day + timedelta(days=10))
    events = earnings_events(universe, tickers, docs, sessions, filed_from)
    events = [e for e in events if e["pre_day"] <= day.isoformat()]

    # Prices.
    saved = json.loads(bars_path.read_text()) if bars_path else None
    price_start = filed_from - timedelta(days=130)
    bars: dict[str, dict[str, dict]] = {}
    sources: dict[str, str] = {}
    wanted = sorted({row["symbol"] for row in universe if row["symbol"] in tickers} | {"SPY"})
    for symbol in wanted:
        if symbol in BLOCKED:
            continue
        got = robinhood_bars(saved, symbol) if saved is not None else {}
        if got:
            bars[symbol] = got
            sources[symbol] = "robinhood_historicals"
            continue
        try:
            bars[symbol] = yahoo_bars(symbol, price_start, day, root)
            sources[symbol] = "yahoo_chart_1d"
        except Exception as exc:
            notes.append(f"prices {symbol}: {exc}")
            bars[symbol] = {}

    record_closed = session_closed(day, now)
    if not record_closed:
        notes.append(f"{day.isoformat()} has not closed yet; its bar is left out")

    def usable(symbol: str, d: str) -> dict | None:
        if d > day.isoformat():
            return None
        if d == day.isoformat() and not record_closed:
            return None
        return bars.get(symbol, {}).get(d)

    # Same population as build_dataset: an event needs its pre and reaction bars.
    kept = []
    for event in events:
        symbol = event["symbol"]
        pre_bar = bars.get(symbol, {}).get(event["pre_day"])
        reaction_bar = bars.get(symbol, {}).get(event["reaction_day"])
        if event["reaction_day"] <= day.isoformat() and not (event["reaction_day"] == day.isoformat() and not record_closed):
            if pre_bar is None or reaction_bar is None:
                continue
            if any(b.get(k) is None for b in (pre_bar, reaction_bar) for k in ("open", "high", "low", "close")):
                continue
        elif pre_bar is None:
            continue
        kept.append(event)
    events = kept

    closes = {
        symbol: {date.fromisoformat(d): b["close"] for d, b in series.items()
                 if b.get("close") is not None and (d < day.isoformat() or record_closed)}
        for symbol, series in bars.items()
    }
    sector_rs(events, closes, sectors)

    quarters = [(y, q) for y in range(filed_from.year - 2, day.year + 1) for q in range(1, 5)]
    eps_frames: list[dict] = []
    rev_frames: list[dict] = []
    for year, quarter in quarters:
        if date(year, 3 * quarter - 2, 1) > day:
            continue
        refresh = (day - date(year, 3 * quarter - 2, 1)).days < 200
        try:
            eps_frames.extend(earnings_frames(root, year, quarter) if not refresh else _eps_fresh(year, quarter, root))
        except Exception as exc:
            notes.append(f"eps frame CY{year}Q{quarter}: {exc}")
        try:
            rev_frames.extend(revenue_frames(year, quarter, root, refresh=refresh))
        except Exception as exc:
            notes.append(f"revenue frame CY{year}Q{quarter}: {exc}")
    eps = trend_map(eps_frames)
    rev = trend_map(rev_frames)
    for event in events:
        filed = date.fromisoformat(event["filed"])
        event["eps_trend"] = match_end(eps.get(event["cik"], {}), filed)
        event["rev_trend"] = match_end(rev.get(event["cik"], {}), filed)
    pit_percentile(events, "eps_trend", "_eps_q")
    pit_percentile(events, "rev_trend", "_rev_q")

    open_keys = open_buy_keys(read_journal(journal))
    session_index = {d: i for i, d in enumerate(sessions)}
    out_events = []
    for event in events:
        enters = day.isoformat() in (event["pre_day"], event["reaction_day"])
        held = (event["symbol"], event["accepted"]) in open_keys
        if not (enters or held):
            continue
        symbol = event["symbol"]
        pos = session_index[date.fromisoformat(event["pre_day"])]
        path = []
        for d in sessions[pos:pos + 23]:
            if d > day:
                break
            if d == day and not record_closed:
                break
            bar = usable(symbol, d.isoformat())
            if bar is None:
                path.append(None)
            else:
                path.append({k: bar.get(k) for k in ("day", "open", "high", "low", "close")})
        while path and path[-1] is None:
            path.pop()
        pre_bar = bars.get(symbol, {}).get(event["pre_day"]) or {}
        reaction_bar = usable(symbol, event["reaction_day"]) or {}
        out_events.append({
            "symbol": symbol,
            "sector": event.get("sector"),
            "filed": event["filed"],
            "accepted": event["accepted"],
            "timing": event["timing"],
            "pre_day": event["pre_day"],
            "reaction_day": event["reaction_day"],
            "pre_close": pre_bar.get("close"),
            "reaction_close": reaction_bar.get("close"),
            "sector_rs": event.get("sector_rs"),
            "_eps_q": event.get("_eps_q"),
            "_rev_q": event.get("_rev_q"),
            "path": path,
            "price_source": sources.get(symbol),
            "event_source": "sec_edgar_8k_item_2_02",
            "held_open": held,
        })
    if any(e["symbol"] in BLOCKED for e in out_events):
        raise RuntimeError("PLTR reached the events file")
    return {
        "day": day.isoformat(),
        "built_at": now.isoformat(),
        "record_session_closed": record_closed,
        "events": out_events,
        "history_events": len(events),
        "open_paper_buys": len(open_keys),
        "notes": notes,
        "paper_only": True,
    }


def _eps_fresh(year: int, quarter: int, root: Path) -> list[dict]:
    url = (
        "https://data.sec.gov/api/xbrl/frames/us-gaap/"
        f"EarningsPerShareDiluted/USD-per-shares/CY{year}Q{quarter}.json"
    )
    payload = fetch_json(url, root, refresh=True, headers=SEC_HEADERS)
    rows = []
    for item in (payload or {}).get("data") or []:
        if item.get("val") is None or item.get("end") is None or item.get("cik") is None:
            continue
        rows.append({"cik": int(item["cik"]), "end": item["end"], "val": item["val"]})
    return rows


def add_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--day", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--journal", type=Path, default=JOURNAL)
    parser.add_argument("--bars", type=Path, help="saved Robinhood get_equity_historicals (bars or historicals)")
    parser.add_argument("--now", help="ISO timestamp used to decide whether the record session has closed")


def run(args) -> int:
    now = None
    if getattr(args, "now", None):
        now = datetime.fromisoformat(args.now.replace("Z", "+00:00"))
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)
    doc = build(date.fromisoformat(args.day), journal=args.journal, bars_path=args.bars, now=now)
    text = json.dumps(doc, indent=2, default=str)
    if "PLTR" in text:
        raise RuntimeError("PLTR reached the events file")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text + "\n")
    print(json.dumps({
        "day": doc["day"], "out": str(args.out), "events": len(doc["events"]),
        "symbols": [e["symbol"] for e in doc["events"]], "notes": doc["notes"], "paper_only": True,
    }, indent=2))
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Build day.json for forward_track.py.")
    add_arguments(parser)
    return run(parser.parse_args(argv))


if __name__ == "__main__":
    sys.exit(main())
