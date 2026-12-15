#!/usr/bin/env python3
"""Phase 4 development run. Confirmation is refused unless a spec clears its dev gate.

  python3 stewards/quantanamo/research/phase4.py dev
  python3 stewards/quantanamo/research/phase4.py confirm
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
from phase4_engine import Market  # noqa: E402
from phase4_stats import bootstrap_diff, net_return, sleeve_dev_gate, summarize  # noqa: E402
from phase4_universe import Membership  # noqa: E402

STORE = HERE / "cache" / "phase4"
PREREG = HERE / "prereg"
DEV_WINDOW = (date(2010, 1, 1), date(2018, 12, 31))
SIDE = 8.0


def spec_hash(spec_id: str) -> str:
    return hashlib.sha256((PREREG / f"{spec_id}.json").read_bytes()).hexdigest()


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


def _ciks(filings: list[dict]) -> dict[int, list[str]]:
    found: dict[int, set[str]] = {}
    for row in filings:
        if row.get("cik") is None:
            continue
        found.setdefault(int(row["cik"]), set()).add(row["symbol"])
    return {cik: sorted(symbols) for cik, symbols in found.items()}


def _cost(trades: list[dict], side_bp: float) -> list[dict]:
    out = []
    for row in trades:
        stock = net_return(row["entry_px"], row["exit_px"], side_bp)
        item = dict(row)
        item["net"] = stock
        item["excess"] = stock - row["spy"]
        out.append(item)
    return out


def _placebo(trades: list[dict], market: Market, *, hold: int, stop: float, target: float | None) -> list[dict]:
    shifted = []
    for trade in trades:
        start = market.index[date.fromisoformat(trade["entry_day"])] + 180
        if start >= len(market.sessions):
            continue
        entry_day = market.sessions[start]
        signal_day = market.sessions[start - 1]
        shifted.append({
            "symbol": trade["symbol"],
            "signal_day": signal_day,
            "entry_day": entry_day,
            "week": engine.week_key(signal_day),
            "rank": 0,
            "hold": hold,
            "stop": stop,
            "target": target,
        })
    return engine.book(shifted, max_new=10_000, max_concurrent=10_000, side_bp=SIDE, market=market)


def _sleeve(name: str, signals: list[dict], market: Market, membership: Membership, caps: dict) -> dict:
    trades = engine.book(
        signals, max_new=caps["max_new_per_week"], max_concurrent=caps["max_concurrent"],
        side_bp=SIDE, market=market,
    )
    engine.add_equal_weight(trades, market, membership)
    summary = summarize(trades)
    summary["mean_vs_equal_weight"] = summarize(trades, field="ew")["mean"]
    summary["signals"] = len(signals)
    doubled = _cost(trades, SIDE * 2)
    summary["mean_2x"] = summarize(doubled)["mean"]
    return {"name": name, "summary": summary, "trades": trades, "signals": signals}


def run_dev() -> dict:
    bars = _prices(STORE / "dev_prices.parquet")
    market = Market(bars)
    filings = engine.load_jsonl(STORE / "dev_filings.jsonl")
    sic = json.loads((STORE / "dev_sic.json").read_text())
    frames = engine.load_jsonl(STORE / "dev_frames.jsonl")
    insider = engine.load_jsonl(STORE / "dev_insider.jsonl")
    ranges = engine.load_sector_map(PREREG / "sic_to_sector.json")
    ciks = _ciks(filings)
    quality = engine.build_quality(frames, ciks)
    eps = engine.build_eps(frames, ciks)
    membership = Membership("sp500")
    print(json.dumps({"event": "loaded", "symbols": len(bars), "filings": len(filings), "insider": len(insider)}), flush=True)

    r1 = {}
    for arm, volratio in (("volratio", True), ("no_volratio", False)):
        signals = engine.r1_signals(
            market, membership, filings, sic, quality, ranges, volratio=volratio, window=DEV_WINDOW,
        )
        print(json.dumps({"event": "r1_signals", "arm": arm, "n": len(signals)}), flush=True)
        r1[arm] = _sleeve(arm, signals, market, membership, {"max_new_per_week": 3, "max_concurrent": 3})
    ranked = sorted(
        (arm for arm, row in r1.items() if row["summary"]["n"] >= 40),
        key=lambda arm: (-(r1[arm]["summary"]["mean"] or -9), arm),
    )
    chosen = ranked[0] if ranked else None
    r1_pass = bool(chosen) and sleeve_dev_gate(r1[chosen]["summary"])

    i1_signals = engine.i1_signals(market, membership, insider, filings, window=DEV_WINDOW)
    print(json.dumps({"event": "i1_signals", "n": len(i1_signals)}), flush=True)
    i1 = _sleeve("cluster_or_large_officer", i1_signals, market, membership, {"max_new_per_week": 2, "max_concurrent": 3})
    placebo = summarize(_placebo(i1["trades"], market, hold=10, stop=0.92, target=1.15))
    i1_pass = sleeve_dev_gate(
        i1["summary"],
        beat_placebo=placebo["mean"] is not None and i1["summary"]["mean"] is not None and i1["summary"]["mean"] > placebo["mean"],
    )

    habitual = engine.p1_signals(market, membership, filings, eps, habitual_only=True, window=DEV_WINDOW)
    other = engine.p1_signals(market, membership, filings, eps, habitual_only=False, window=DEV_WINDOW)
    print(json.dumps({"event": "p1_signals", "habitual": len(habitual), "other": len(other)}), flush=True)
    p1 = _sleeve("habitual_grower", habitual, market, membership, {"max_new_per_week": 6, "max_concurrent": 2})
    open_caps = {"max_new_per_week": 10_000, "max_concurrent": 10_000}
    habit_mean = _sleeve("habitual_all", habitual, market, membership, open_caps)["summary"]["mean"]
    other_mean = _sleeve("other_all", other, market, membership, open_caps)["summary"]["mean"]
    p1_pass = sleeve_dev_gate(p1["summary"]) and habit_mean is not None and other_mean is not None and habit_mean > other_mean

    live = engine.live_bundle(market, membership, filings, eps, sic, ranges, window=DEV_WINDOW, side_bp=SIDE)
    engine.add_equal_weight(live, market, membership)
    live_summary = summarize(live)

    sleeves = {
        "R1": r1[chosen] if chosen else None,
        "I1": i1,
        "P1": p1,
        "live_bundle": {"summary": live_summary, "trades": live, "signals": [
            {"symbol": row["symbol"], "signal_day": date.fromisoformat(row["signal_day"]), "sector": row.get("sector"),
             "entry_day": date.fromisoformat(row["entry_day"]), "week": row["week"], "rank": 0, "hold": 15, "stop": 0.93}
            for row in live
        ]},
    }
    s1 = {}
    s1_pass = False
    for name, sleeve in sleeves.items():
        if sleeve is None:
            continue
        for signal in sleeve["signals"]:
            if not signal.get("sector"):
                signal["sector"] = engine.sector_etf(sic.get(signal["symbol"]), signal["signal_day"], ranges)
        gated_signals = engine.apply_sector_gate(sleeve["signals"], market) if name != "live_bundle" else [
            signal for signal in sleeve["signals"] if _kept(signal, market)
        ]
        if name == "live_bundle":
            gated_trades = [row for row in live if _kept(
                {"signal_day": date.fromisoformat(row["signal_day"]), "sector": row.get("sector")}, market,
            )]
        else:
            caps = {"R1": (3, 3), "I1": (2, 3), "P1": (6, 2)}[name]
            gated_trades = engine.book(
                gated_signals, max_new=caps[0], max_concurrent=caps[1], side_bp=SIDE, market=market,
            )
        diff = bootstrap_diff(gated_trades, sleeve["trades"])
        s1[name] = {
            "ungated": sleeve["summary"] if name != "live_bundle" else live_summary,
            "gated_n": len(gated_trades),
            "gated": summarize(gated_trades),
            "bootstrap": diff,
        }
        if sleeve["summary"]["n"] >= 40 and diff and diff["above_zero"]:
            s1_pass = True

    report = {
        "holdout_used": False,
        "confirmation_used": False,
        "window": "SP500 2010-01-01..2018-12-31",
        "cost_bp_per_side": SIDE,
        "specs": {
            "R1.0": {
                "sha256": spec_hash("R1.0"),
                "arms": {arm: row["summary"] for arm, row in r1.items()},
                "chosen": chosen,
                "dev_pass": r1_pass,
            },
            "I1.0": {
                "sha256": spec_hash("I1.0"),
                "summary": i1["summary"],
                "placebo": placebo,
                "dev_pass": i1_pass,
            },
            "P1.0": {
                "sha256": spec_hash("P1.0"),
                "summary": p1["summary"],
                "habitual_mean_uncapped": habit_mean,
                "other_mean_uncapped": other_mean,
                "dev_pass": p1_pass,
            },
            "S1.0": {
                "sha256": spec_hash("S1.0"),
                "sleeves": s1,
                "dev_pass": s1_pass,
            },
        },
    }
    (HERE / "phase4_dev.json").write_text(json.dumps(report, indent=2, default=str))
    print(json.dumps({spec: row["dev_pass"] for spec, row in report["specs"].items()}), flush=True)
    return report


def _kept(signal: dict, market: Market) -> bool:
    ranks = engine.sector_ranks(market, signal["signal_day"])
    etf = signal.get("sector")
    if not ranks or not etf or etf not in ranks:
        return False
    return ranks[etf] <= (6 if len(ranks) >= 11 else 5)


def confirmation_allowed(report: dict) -> list[str]:
    if report.get("confirmation_used"):
        raise RuntimeError("the confirmation set was already scored")
    passed = [spec for spec, row in report.get("specs", {}).items() if row.get("dev_pass")]
    if not passed:
        raise RuntimeError("no spec cleared the development gate, so the confirmation set stays untouched")
    return passed


def confirm() -> dict:
    path = HERE / "phase4_dev.json"
    if not path.exists():
        raise RuntimeError("development has not been run")
    return {"allowed": confirmation_allowed(json.loads(path.read_text()))}


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])[:1]
    if command == ["dev"]:
        print(json.dumps(run_dev(), indent=2, default=str))
        return 0
    if command == ["confirm"]:
        print(json.dumps(confirm(), indent=2, default=str))
        return 0
    if command == ["hash"]:
        print(json.dumps({spec: spec_hash(spec) for spec in ("R1.0", "I1.0", "S1.0", "P1.0")}, indent=2))
        return 0
    print(json.dumps({"error": "use dev, confirm, or hash"}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
