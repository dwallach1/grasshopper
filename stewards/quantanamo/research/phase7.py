#!/usr/bin/env python3
"""Score the frozen E7.0 filing rules. Confirm is S&P 600 from 2021-03-31.

  python3 stewards/quantanamo/research/phase7.py dev
  python3 stewards/quantanamo/research/phase7.py confirm
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
QNT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(QNT / "data"))

import phase4_engine as base  # noqa: E402
import phase6_engine as vol  # noqa: E402
import phase7_events as events  # noqa: E402
from phase4_fetch import _rows_from_columns  # noqa: E402
from phase4_universe import Membership  # noqa: E402
from vendors import company_tickers, extra_submissions, submissions  # noqa: E402

STORE = HERE / "cache" / "phase4"
INSIDER = HERE / "cache" / "raw" / "insider"
DEV = (date(2010, 1, 1), date(2018, 12, 31))
CONFIRM = (date(2021, 3, 31), date(2025, 6, 30))
CACHE = HERE / "cache"


def _prices(*paths: Path) -> dict:
    bars: dict = {}
    for path in paths:
        if not path.exists():
            continue
        columns = pq.read_table(path).to_pydict()
        for i, symbol in enumerate(columns["symbol"]):
            bars.setdefault(symbol, {})[date.fromisoformat(columns["day"][i])] = {
                "open": columns["open"][i], "high": columns["high"][i], "low": columns["low"][i],
                "close": columns["close"][i], "adj": columns["adj"][i], "volume": columns["volume"][i],
            }
    return bars


def _zips(start: str, end: str) -> list[Path]:
    found = []
    for path in sorted(INSIDER.glob("*_form345.zip")):
        name = path.name[:6]
        if start <= name <= end and path.stat().st_size > 1000:
            found.append(path)
    return found


def _symbols(indexes: tuple[str, ...], window: tuple[date, date]) -> list[str]:
    found = set()
    for name in indexes:
        found |= set(Membership(name).ever(*window))
    return sorted(found - events.EXCLUDED)


def _missing(indexes, window, bars) -> list[dict]:
    out = []
    for name in indexes:
        members = Membership(name).ever(*window)
        have = {symbol for symbol, days in bars.items() if any(window[0] <= day <= window[1] for day in days)}
        missing = [symbol for symbol in members if symbol not in have and symbol not in events.EXCLUDED]
        out.append({"index": name, "members": len(members), "missing_bars": len(missing)})
    return out


def _index_filings(symbols: list[str], dest: Path | None = None) -> list[dict]:
    """SC 13D rows, and a jsonl of 4 / 8-K / SC 13D when dest is set."""
    tickers = company_tickers(CACHE)
    rows = []
    handle = dest.open("w") if dest is not None else None
    unmatched = 0
    try:
        for i, symbol in enumerate(symbols, start=1):
            cik = tickers.get(symbol)
            if cik is None:
                unmatched += 1
                continue
            try:
                doc = submissions(CACHE, cik)
            except Exception:
                continue
            blocks = [_rows_from_columns((doc.get("filings") or {}).get("recent") or {})]
            for extra in (doc.get("filings") or {}).get("files") or []:
                name = extra.get("name")
                if not name:
                    continue
                try:
                    blocks.append(_rows_from_columns(extra_submissions(CACHE, cik, name)))
                except Exception:
                    continue
            for block in blocks:
                for row in block:
                    form = row.get("form") or ""
                    if form not in {"4", "4/A", "8-K", "8-K/A", "SC 13D"}:
                        continue
                    record = {
                        "symbol": symbol, "form": form, "accepted": row.get("acceptanceDateTime") or "",
                        "accession": row.get("accessionNumber") or "", "filed": row.get("filingDate") or "",
                        "items": row.get("items") or "",
                    }
                    if handle is not None:
                        handle.write(json.dumps(record) + "\n")
                    if form == "SC 13D":
                        rows.append(record)
            if i % 100 == 0:
                print(json.dumps({"event": "filings_index", "done": i, "sc13d": len(rows)}), flush=True)
    finally:
        if handle is not None:
            handle.close()
    print(json.dumps({"event": "filings_index_done", "sc13d": len(rows), "unmatched_cik": unmatched}), flush=True)
    return rows


def _trades(prepared: list[dict], market, arrs, hold: int) -> list[dict]:
    out = []
    for event in prepared:
        i = market.index.get(event["entry_day"])
        arr = arrs.get(event["symbol"])
        if i is None or arr is None:
            continue
        bar = market.bar(event["symbol"], event["entry_day"])
        if bar is None or bar.get(event["fill"]) is None:
            continue
        entry = float(bar[event["fill"]])
        atr = vol_atr(arr, i)
        if atr is None or entry <= 0 or not (arr["close"][i] > 0):
            continue
        start_j = i if event["fill"] == "open" else i + 1
        later = []
        for j in range(start_j, start_j + hold):
            if j >= len(arr["close"]) or not (arr["close"][j] > 0):
                later = []
                break
            later.append(float(arr["close"][j]))
        if len(later) < hold:
            continue
        got = walk(entry, later, hold)
        if got is None:
            continue
        exit_px, why, step = got
        out.append({
            "symbol": event["symbol"],
            "entry_day": event["entry_day"],
            "exit_day": market.sessions[start_j + step - 1],
            "entry_px": entry,
            "exit_px": exit_px,
            "why": why,
            "atr_pct": atr / float(arr["close"][i]),
            "strength": event["strength"],
            "net": vol.net_return(entry, exit_px, atr / float(arr["close"][i])),
        })
    return out


def vol_atr(arr, i: int):
    return __import__("phase6_engine")._atr(arr["high"], arr["low"], arr["close"], i)


def walk(entry: float, later: list[float], hold: int):
    for step, close in enumerate(later, start=1):
        if close <= entry * 0.93:
            return close, "line", step
        if step == hold:
            return close, "time", step
    return None


def _excess(rows, arrs, members_on, index):
    for row in rows:
        start = index[row["entry_day"]]
        stop = index[row["exit_day"]]
        rets = []
        for symbol in members_on(row["entry_day"]):
            arr = arrs.get(symbol)
            if arr is None or not (arr["close"][start] > 0) or arr["close"][stop] != arr["close"][stop]:
                continue
            if arr["close"][start] == arr["close"][start]:
                rets.append(float(arr["close"][stop] / arr["close"][start] - 1))
        if len(rets) < 20:
            row["baseline"] = None
            row["excess"] = None
        else:
            row["baseline"] = sum(rets) / len(rets)
            row["excess"] = row["net"] - row["baseline"]


def _finish_exit_day(rows, market, hold_fill_open: bool):
    return rows


def score(bars, purchases, thirteen, earnings, window, indexes) -> dict:
    market = base.Market(bars)
    books = [Membership(name) for name in indexes]
    def members_on(day):
        found = set()
        for book in books:
            found |= set(book.on(day))
        return found - events.EXCLUDED
    symbols = set()
    for book in books:
        symbols |= set(book.ever(*window))
    symbols -= events.EXCLUDED
    accepted = events.load_acceptances([
        STORE / "dev_filings.jsonl", STORE / "sp400_filings.jsonl", STORE / "later_filings.jsonl",
        STORE / "sp600_filings.jsonl",
    ])
    sessions = market.sessions
    index = market.index
    kept = [row for row in purchases if row["symbol"] in symbols]
    e1, e2 = events.clusters(kept, sessions, index, accepted)
    e1 = [row for row in e1 if row["symbol"] in members_on(row["entry_day"]) and window[0] <= row["entry_day"] <= window[1]]
    e2 = [row for row in e2 if row["symbol"] in members_on(row["entry_day"]) and window[0] <= row["entry_day"] <= window[1]]
    e3 = [
        row for row in events.form_13d(thirteen, sessions, index)
        if row["symbol"] in members_on(row["entry_day"]) and window[0] <= row["entry_day"] <= window[1]
    ]
    e5 = []
    for row in e1:
        i = index[row["entry_day"]]
        if any(day in index and 0 <= i - index[day] <= 10 for day in earnings.get(row["symbol"], ())):
            e5.append(row)
    arrs = {symbol: vol.pack(market, symbol) for symbol in set(bars) if symbol in symbols or symbol == "SPY"}
    report = {"rules": {}, "skipped_without_acceptance": None}
    named = {"E1": e1, "E2": e2, "E3": e3, "E5": e5}
    for name, prepared in named.items():
        trades = _trades(prepared, market, arrs, 15)
        _excess(trades, arrs, members_on, index)
        book = vol.run_book(trades, market, window)
        summary = vol.summarize_trades(book["trades"])
        report["rules"][name] = {
            "signals": len(prepared),
            "with_path": len(trades),
            "taken": len(book["trades"]),
            "summary": summary,
            "book": {key: book[key] for key in ("end", "cagr", "max_drawdown")},
            "pass_part": vol.passes(summary, book["max_drawdown"], require_t=False),
            "pass_dev": vol.passes(summary, book["max_drawdown"], require_t=True),
        }
        print(json.dumps({"event": "rule", "rule": name, "n": summary["n"], "mean": summary["mean_excess"]}), flush=True)
    report["rules"]["E4"] = {"signals": 0, "note": "not scored: authorization text was not retrieved, so the 5% of market cap test was not applied"}
    return report


def _earnings(paths: list[Path]) -> dict[str, set[date]]:
    market_sessions = None
    rows = []
    for path in paths:
        if path.exists():
            rows.extend(base.load_jsonl(path))
    # Session alignment uses the caller's market. Store raw acceptance and resolve later if needed.
    return rows


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])[:1]
    if command == ["dev"]:
        bars = _prices(STORE / "dev_prices.parquet", STORE / "sp400_prices.parquet")
        market = base.Market(bars)
        symbols = set(_symbols(("sp500", "sp400"), DEV))
        purchases = events.parse_purchases(_zips("2010q1", "2018q4"), symbols)
        print(json.dumps({"event": "purchases", "n": len(purchases)}), flush=True)
        thirteen = _index_filings(sorted(symbols))
        filings = []
        for path in (STORE / "dev_filings.jsonl", STORE / "sp400_filings.jsonl"):
            if path.exists():
                filings.extend(base.load_jsonl(path))
        earnings = {}
        for row in filings:
            if "2.02" not in (row.get("items") or ""):
                continue
            session = base._reaction(row.get("accepted") or "", market.sessions, market.index)
            if session is not None:
                earnings.setdefault(row["symbol"], set()).add(session)
        report = score(bars, purchases, thirteen, earnings, DEV, ("sp500", "sp400"))
        report["missing"] = _missing(("sp500", "sp400"), DEV, bars)
        (HERE / "phase7_dev.json").write_text(json.dumps(report, indent=2, default=str))
        print(json.dumps({name: row.get("pass_dev") for name, row in report["rules"].items() if "pass_dev" in row}))
        return 0
    if command == ["confirm"]:
        looks = (HERE / "prereg" / "E7_LOOKS.md").read_text()
        if "S&P 600 confirm scored" in looks:
            raise RuntimeError("the S&P 600 confirm window was already scored")
        bars = _prices(STORE / "later_prices.parquet", STORE / "sp600_prices.parquet", STORE / "dev_prices.parquet")
        symbols = set(_symbols(("sp600",), CONFIRM))
        path = STORE / "sp600_filings.jsonl"
        thirteen = _index_filings(sorted(symbols), path)
        purchases = events.parse_purchases(_zips("2021q1", "2025q2"), symbols)
        market = base.Market(bars)
        filings = base.load_jsonl(path) if path.exists() else []
        earnings = {}
        for row in filings:
            if "2.02" not in (row.get("items") or ""):
                continue
            session = base._reaction(row.get("accepted") or "", market.sessions, market.index)
            if session is not None:
                earnings.setdefault(row["symbol"], set()).add(session)
        report = score(bars, purchases, thirteen, earnings, CONFIRM, ("sp600",))
        report["missing"] = _missing(("sp600",), CONFIRM, bars)
        dev = json.loads((HERE / "phase7_dev.json").read_text())
        passed = []
        for name in ("E1", "E2", "E3", "E5"):
            if dev["rules"][name]["pass_dev"] and report["rules"][name]["pass_part"]:
                passed.append(name)
        (HERE / "phase7_confirm.json").write_text(json.dumps({"confirm": report, "passed": passed}, indent=2, default=str))
        (HERE / "prereg" / "E7_LOOKS.md").write_text(looks + "\nS&P 600 confirm scored once on " + date.today().isoformat() + " for E1, E2, E3, E5. E4 was not scored.\n")
        print(json.dumps({"passed": passed}))
        return 0
    print(json.dumps({"error": "use dev or confirm"}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
