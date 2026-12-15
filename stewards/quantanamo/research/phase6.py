#!/usr/bin/env python3
"""Score the frozen V6.0 rules. Confirm is S&P 400, 2019 through 2025-06.

  python3 stewards/quantanamo/research/phase6.py dev
  python3 stewards/quantanamo/research/phase6.py confirm
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import phase4_engine as base  # noqa: E402
import phase5_book as bundle  # noqa: E402
import phase6_engine as vol  # noqa: E402
from phase4_universe import Membership  # noqa: E402

STORE = HERE / "cache" / "phase4"
DEV = (date(2010, 1, 1), date(2018, 12, 31))
CONFIRM = (date(2019, 1, 1), date(2025, 6, 30))
SPENT = (date(2025, 7, 1), date(2026, 12, 31))
HOLDS = {"V1": 5, "V2": 10, "V3": 5, "V4": 10, "V5": 5}


def _prices(*paths: Path) -> dict:
    bars: dict = {}
    for path in paths:
        table = pq.read_table(path)
        columns = table.to_pydict()
        for i, symbol in enumerate(columns["symbol"]):
            bars.setdefault(symbol, {})[date.fromisoformat(columns["day"][i])] = {
                "open": columns["open"][i], "high": columns["high"][i], "low": columns["low"][i],
                "close": columns["close"][i], "adj": columns["adj"][i], "volume": columns["volume"][i],
            }
    return bars


def _spy_reference(market, window) -> float | None:
    sessions = [day for day in market.sessions if window[0] <= day <= window[1]]
    if len(sessions) < 2:
        return None
    start = market.bar("SPY", sessions[0])
    end = market.bar("SPY", sessions[-1])
    if not start or not end or start["close"] <= 0:
        return None
    span = (sessions[-1] - sessions[0]).days
    return (end["close"] / start["close"]) ** (365.25 / span) - 1


def _missing(index: str, window, bars) -> dict:
    members = Membership(index).ever(*window)
    have = set()
    for symbol, days in bars.items():
        if any(window[0] <= day <= window[1] for day in days):
            have.add(symbol)
    missing = [symbol for symbol in members if symbol not in have and symbol not in vol.EXCLUDED]
    return {"index": index, "members": len(members), "missing": len(missing)}


def score(bars, filings, frames, window, indexes: tuple[str, ...]) -> dict:
    market = base.Market(bars)
    books = [Membership(name) for name in indexes]
    def members_on(day):
        found = set()
        for book in books:
            found |= set(book.on(day))
        return found - vol.EXCLUDED
    symbols = sorted(members_on(window[1]) | members_on(window[0]) | set(vol.EXCLUDED))
    # Pack every symbol that has bars, including SPY for the abnormal return.
    arrays = {}
    for symbol in set(bars) | {"SPY"}:
        packed = vol.pack(market, symbol)
        if packed is not None:
            arrays[symbol] = packed
    print(json.dumps({"event": "packed", "symbols": len(arrays)}), flush=True)
    top = vol.top_vol_by_day(market, members_on, arrays)
    events = vol.earnings_days(filings, market)
    rules = vol.build_signals(market, arrays, events, top, members_on)
    # Keep signals whose entry is inside the window.
    report = {"spy_reference_cagr": _spy_reference(market, window), "rules": {}}
    for name, rows in rules.items():
        rows = [row for row in rows if window[0] <= row["entry_day"] <= window[1]]
        vol.attach_excess(rows, arrays, top, market.index)
        book = vol.run_book(rows, market, window)
        summary = vol.summarize_trades(book["trades"])
        ratcheted = _ratchet(rows, arrays, market, HOLDS[name])
        vol.attach_excess(ratcheted, arrays, top, market.index)
        ratchet_book = vol.run_book(ratcheted, market, window)
        report["rules"][name] = {
            "signals": len(rows),
            "summary": summary,
            "book": {key: book[key] for key in ("end", "cagr", "max_drawdown", "n_days")},
            "taken": len(book["trades"]),
            "ratchet": vol.summarize_trades(ratchet_book["trades"]),
            "ratchet_drawdown": ratchet_book["max_drawdown"],
            "pass_dev": vol.passes(summary, book["max_drawdown"], require_t=True),
            "pass_confirm": vol.passes(summary, book["max_drawdown"], require_t=False),
        }
        print(json.dumps({"event": "rule", "rule": name, "n": summary["n"], "mean": summary["mean_excess"]}), flush=True)
    report["live_bundle"] = _bundle(market, filings, frames, books, window, arrays, top)
    return report


def _bundle(market, filings, frames, books, window, arrays, top) -> dict:
    ciks: dict[int, set[str]] = {}
    for row in filings:
        if row.get("cik") is None:
            continue
        ciks.setdefault(int(row["cik"]), set()).add(row["symbol"])
    yoy = bundle.yoy_series(frames, {cik: sorted(names) for cik, names in ciks.items()})
    class One:
        def on(self, day):
            found = set()
            for book in books:
                found |= set(book.on(day))
            return found - vol.EXCLUDED
    events = bundle.candidates(market, One(), filings, yoy, window=window)
    rows = []
    for event in events:
        if event["symbol"] in vol.EXCLUDED:
            continue
        rows.append({
            "symbol": event["symbol"],
            "entry_day": event["entry_day"],
            "exit_day": event["exit_day"],
            "entry_px": event["entry_px"],
            "exit_px": event["exit_px"],
            "atr_pct": 0.0,
            "strength": event["yoy"],
            "net": vol.net_return(event["entry_px"], event["exit_px"], 0.0),
        })
    vol.attach_excess(rows, arrays, top, market.index)
    book = vol.run_book(rows, market, window)
    return {"summary": vol.summarize_trades(book["trades"]), "book": {key: book[key] for key in ("end", "cagr", "max_drawdown")}, "taken": len(book["trades"])}


def _ratchet(rows, arrays, market, hold: int) -> list[dict]:
    out = []
    for row in rows:
        i = market.index[row["entry_day"]]
        path = vol._close_path(arrays[row["symbol"]], i, hold)
        if path is None:
            continue
        got = vol.exit_ratchet([px for _j, px in path], hold=hold)
        if got is None:
            continue
        exit_px, why, hold_i = got
        item = dict(row)
        item["exit_px"] = float(exit_px)
        item["exit_day"] = market.sessions[i + hold_i]
        item["why"] = why
        item["net"] = vol.net_return(row["entry_px"], float(exit_px), row["atr_pct"])
        out.append(item)
    return out


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])[:1]
    if command == ["dev"]:
        bars = _prices(STORE / "dev_prices.parquet", STORE / "sp400_prices.parquet")
        filings = base.load_jsonl(STORE / "dev_filings.jsonl") + base.load_jsonl(STORE / "sp400_filings.jsonl")
        frames = base.load_jsonl(STORE / "dev_frames.jsonl")
        report = score(bars, filings, frames, DEV, ("sp500", "sp400"))
        report["missing"] = [_missing("sp500", DEV, bars), _missing("sp400", (date(2011, 11, 20), DEV[1]), bars)]
        (HERE / "phase6_dev.json").write_text(json.dumps(report, indent=2, default=str))
        print(json.dumps({name: row["pass_dev"] for name, row in report["rules"].items()}))
        return 0
    if command == ["confirm"]:
        looks = (HERE / "prereg" / "V6_LOOKS.md").read_text()
        if "scored" in looks and "S&P 400 confirm scored" in looks:
            raise RuntimeError("the S&P 400 confirm window was already scored")
        bars = _prices(STORE / "later_prices.parquet", STORE / "sp400_prices.parquet")
        filings = base.load_jsonl(STORE / "later_filings.jsonl") + base.load_jsonl(STORE / "sp400_filings.jsonl")
        frames = base.load_jsonl(STORE / "later_frames.jsonl")
        confirm = score(bars, filings, frames, CONFIRM, ("sp400",))
        confirm["missing"] = [_missing("sp400", CONFIRM, bars)]
        contaminated = score(bars, filings, frames, CONFIRM, ("sp500",))
        spent = score(bars, filings, frames, SPENT, ("sp500", "sp400"))
        dev = json.loads((HERE / "phase6_dev.json").read_text())
        passed = []
        for name in HOLDS:
            if dev["rules"][name]["pass_dev"] and confirm["rules"][name]["pass_confirm"]:
                passed.append(name)
        (HERE / "phase6_confirm.json").write_text(json.dumps({
            "confirm": confirm, "contaminated_sp500": contaminated, "spent": spent, "passed": passed,
        }, indent=2, default=str))
        note = "\nS&P 400 confirm scored once on " + date.today().isoformat() + " for " + ", ".join(HOLDS) + ".\n"
        (HERE / "prereg" / "V6_LOOKS.md").write_text(looks + note)
        print(json.dumps({"passed": passed}))
        return 0
    print(json.dumps({"error": "use dev or confirm"}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
