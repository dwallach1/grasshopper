#!/usr/bin/env python3
"""Core plus satellite. Dev is 2010-2018. The second period is a fresh book.

  python3 stewards/quantanamo/research/phase5.py dev
  python3 stewards/quantanamo/research/phase5.py later
"""
from __future__ import annotations

import hashlib
import json
import sys
from datetime import date
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import phase4_engine as engine  # noqa: E402
import phase5_book as book  # noqa: E402
from phase4_universe import Membership  # noqa: E402

STORE = HERE / "cache" / "phase4"
VARIANTS = ("A", "B", "C50", "C70", "D50", "D70")
DEV = (date(2010, 1, 1), date(2018, 12, 31))
SECOND = (date(2019, 1, 1), date(2025, 6, 30))
HOLDOUT = (date(2025, 7, 1), date(2026, 12, 31))


def spec_hash() -> str:
    return hashlib.sha256((HERE / "prereg" / "C5.0.json").read_bytes()).hexdigest()


def _prices(path: Path) -> dict:
    table = pq.read_table(path)
    columns = table.to_pydict()
    bars: dict = {}
    for i, symbol in enumerate(columns["symbol"]):
        bars.setdefault(symbol, {})[date.fromisoformat(columns["day"][i])] = {
            "open": columns["open"][i],
            "high": columns["high"][i],
            "low": columns["low"][i],
            "close": columns["close"][i],
            "adj": columns["adj"][i],
            "volume": columns["volume"][i],
        }
    return bars


def _run(label: str, window: tuple[date, date], prices: Path, filings: Path, frames: Path) -> dict:
    market = engine.Market(_prices(prices))
    filing_rows = engine.load_jsonl(filings)
    frame_rows = engine.load_jsonl(frames)
    ciks: dict[int, set[str]] = {}
    for row in filing_rows:
        if row.get("cik") is None:
            continue
        ciks.setdefault(int(row["cik"]), set()).add(row["symbol"])
    yoy = book.yoy_series(frame_rows, {cik: sorted(symbols) for cik, symbols in ciks.items()})
    events = book.candidates(market, Membership("sp500"), filing_rows, yoy, window=window)
    print(json.dumps({"event": "candidates", "window": label, "n": len(events)}), flush=True)
    rows = {}
    for variant in VARIANTS:
        rows[variant] = book.simulate(market, events, variant=variant, window=window)
        print(json.dumps({"event": "variant", "window": label, "variant": variant,
                          "cagr": rows[variant]["cagr"], "sharpe": rows[variant]["sharpe"]}), flush=True)
    return {"window": label, "events": len(events), "variants": rows}


def _beats(challenger: dict, base: dict) -> bool:
    for key in ("sharpe", "cagr"):
        if challenger.get(key) is None or base.get(key) is None or challenger[key] <= base[key]:
            return False
    return True


def gate(dev: dict, second: dict | None) -> dict:
    """A variant replaces B only when both periods beat B on Sharpe and CAGR."""
    out = {}
    base_dev = dev["variants"]["B"]
    base_second = None if second is None else second["variants"]["B"]
    for variant in ("C50", "C70", "D50", "D70"):
        dev_ok = _beats(dev["variants"][variant], base_dev)
        second_ok = bool(base_second) and _beats(second["variants"][variant], base_second)
        out[variant] = {"dev": dev_ok, "second": second_ok, "replaces_B": dev_ok and second_ok}
    out["any"] = any(row["replaces_B"] for row in out.values() if isinstance(row, dict))
    return out


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])[:1]
    if command == ["dev"]:
        report = _run("dev", DEV, STORE / "dev_prices.parquet", STORE / "dev_filings.jsonl", STORE / "dev_frames.jsonl")
        report["sha256"] = spec_hash()
        (HERE / "phase5_dev.json").write_text(json.dumps(report, indent=2))
        print(json.dumps(report, indent=2))
        return 0
    if command == ["later"]:
        report = {
            "sha256": spec_hash(),
            "second": _run("second", SECOND, STORE / "later_prices.parquet", STORE / "later_filings.jsonl", STORE / "later_frames.jsonl"),
            "holdout": _run("holdout", HOLDOUT, STORE / "later_prices.parquet", STORE / "later_filings.jsonl", STORE / "later_frames.jsonl"),
        }
        dev = json.loads((HERE / "phase5_dev.json").read_text())
        report["gate"] = gate(dev, report["second"])
        (HERE / "phase5_later.json").write_text(json.dumps(report, indent=2))
        print(json.dumps({"gate": report["gate"]}, indent=2))
        return 0
    print(json.dumps({"error": "use dev or later"}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
