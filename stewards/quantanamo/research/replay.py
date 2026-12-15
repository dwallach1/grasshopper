#!/usr/bin/env python3
"""Replay the earnings rank and the exit path on saved daily bars.

The live sheet order and the live exit line are not changed. Shadow scores
and the profit ratchet are measured here and left in shadow. A return is the
close-to-close of bars in the file, minus 10 bps of assumed cost. A missing
bar drops the event. No price is filled in.

  python3 stewards/quantanamo/research/replay.py
  python3 stewards/quantanamo/research/replay.py --bars path.json --earnings path.json

This sample cannot promote either rule. See SHADOW.md.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
QNT = ROOT / "quantanamo"
if str(QNT) not in sys.path:
    sys.path.insert(0, str(QNT))

import earnings_sheet  # noqa: E402
import exit_ratchet  # noqa: E402
import rank_score  # noqa: E402

COST = Decimal("0.001")  # 10 bps, an assumption applied to both sides
HOLD = 5
EXIT_HOLD = 15
SIX = Decimal("0.000001")
BLOCKED = frozenset({"PLTR"})


def _q(number: Decimal) -> str:
    text = format(number.quantize(SIX, rounding=ROUND_HALF_UP), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def _decimal(value) -> Decimal | None:
    if value is None or isinstance(value, bool) or value == "":
        return None
    try:
        number = Decimal(str(value))
    except Exception:
        return None
    if not number.is_finite():
        return None
    return number


def _day(value: str) -> date:
    return date.fromisoformat(str(value)[:10])


def load_bars(path: Path) -> tuple[dict, dict]:
    doc = json.loads(path.read_text())
    parsed = {}
    for symbol, rows in (doc.get("symbols") or {}).items():
        name = str(symbol).upper()
        if name in BLOCKED:
            raise ValueError("PLTR is not a replay name")
        bars = {}
        for row in rows:
            if not isinstance(row, list) or len(row) < 6:
                continue
            day = _day(row[0])
            bar = {
                "day": day.isoformat(),
                "open": _decimal(row[1]),
                "high": _decimal(row[2]),
                "low": _decimal(row[3]),
                "close": _decimal(row[4]),
                "volume": _decimal(row[5]),
            }
            if len(row) > 6 and row[6] is True:
                bar["interpolated"] = True
            if bar["close"] is None:
                continue
            bars[day] = bar
        parsed[name] = bars
    return parsed, doc


def load_earnings(path: Path) -> tuple[dict, dict]:
    doc = json.loads(path.read_text())
    parsed = {}
    for symbol, rows in (doc.get("symbols") or {}).items():
        name = str(symbol).upper()
        if name in BLOCKED:
            raise ValueError("PLTR is not a replay name")
        quarters = []
        for row in rows:
            quarters.append({
                "date": _day(row["date"]),
                "timing": row.get("timing"),
                "actual": _decimal(row.get("actual")),
                "estimate": _decimal(row.get("estimate")),
            })
        parsed[name] = quarters
    return parsed, doc


def _close_on(bars: dict, day: date):
    bar = bars.get(day)
    if not isinstance(bar, dict) or bar.get("interpolated") is True:
        return None
    return bar.get("close")


def _forward_close(bars: dict, entry: date, sessions: int):
    cursor = entry
    for _ in range(sessions):
        cursor = earnings_sheet.next_session(cursor)
        if cursor is None:
            return None
        if _close_on(bars, cursor) is None:
            return None
    return _close_on(bars, cursor)


def _exit_bars(bars: dict, entry: date, sessions: int) -> list[dict]:
    found = []
    cursor = entry
    for _ in range(sessions):
        cursor = earnings_sheet.next_session(cursor)
        if cursor is None:
            break
        bar = bars.get(cursor)
        if not isinstance(bar, dict):
            break
        found.append(bar)
    return found


def _mean(values: list[Decimal]) -> str | None:
    if not values:
        return None
    return _q(sum(values) / Decimal(len(values)))


def _without_largest(values: list[Decimal], count: int = 2) -> str | None:
    if len(values) <= count:
        return None
    ordered = sorted(values)
    return _mean(ordered[:-count])


def _net(gross: Decimal) -> Decimal:
    return gross - COST


def build_events(bars: dict, earnings: dict, market: dict | None) -> tuple[list[dict], list[dict]]:
    events = []
    dropped = []
    for symbol, quarters in sorted(earnings.items()):
        symbol_bars = bars.get(symbol)
        if not symbol_bars:
            dropped.append({"symbol": symbol, "why": "no bars"})
            continue
        sheet_bars = {}
        for day, bar in symbol_bars.items():
            if bar.get("interpolated") is True:
                continue
            sheet_bars[day] = {"day": day, "high": bar.get("high"), "close": bar.get("close"), "volume": bar.get("volume")}
        for quarter in quarters:
            if quarter["actual"] is None:
                continue
            report = quarter["date"]
            timing = quarter["timing"] if quarter["timing"] in {"am", "pm"} else None
            entry_day = earnings_sheet.entry_session_for(report, timing)
            if entry_day is None:
                dropped.append({"symbol": symbol, "report": report.isoformat(), "why": "no entry session"})
                continue
            entry_px = _close_on(symbol_bars, entry_day)
            later = _forward_close(symbol_bars, entry_day, HOLD)
            if entry_px is None or later is None or entry_px <= 0:
                dropped.append({"symbol": symbol, "report": report.isoformat(), "why": "missing close"})
                continue
            window = earnings_sheet.beat_window(
                [{"date": row["date"], "actual": row["actual"], "estimate": row["estimate"]} for row in quarters],
                report,
                6,
            )
            move, _move_why = earnings_sheet.prior_rth_move(report, sheet_bars)
            off, _off_why = earnings_sheet.off_52w(report, sheet_bars)
            shadow = rank_score.shadow_for(
                symbol=symbol,
                report_date=report,
                beats=window["beats"],
                compared=window["compared"],
                off_52w=off,
                prior_rth=move,
                bars=sheet_bars,
                market_bars=market,
                implied_rows=None,
            )
            gross = (later - entry_px) / entry_px
            path = _exit_bars(symbol_bars, entry_day, EXIT_HOLD)
            structural = exit_ratchet.replay_structural(entry=entry_px, bars=path, hold_sessions=EXIT_HOLD)
            ratchet = exit_ratchet.replay_ratchet(entry=entry_px, bars=path, hold_sessions=EXIT_HOLD)
            events.append({
                "symbol": symbol,
                "report": report.isoformat(),
                "timing": timing,
                "entry": entry_day.isoformat(),
                "entry_price": _q(entry_px),
                "forward_5s": _q(_net(gross)),
                "forward_5s_gross": _q(gross),
                "beats": window["beats"],
                "compared": window["compared"],
                "beat_history_6of6": bool(window["flag"]),
                "off_52w": None if off is None else earnings_sheet._q6(off),
                "prior_rth": None if move is None else earnings_sheet._q6(move),
                "shadow": shadow,
                "structural_return": structural["return"] if structural["complete"] else None,
                "structural_reason": structural["reason"],
                "ratchet_return": ratchet["return"] if ratchet["complete"] else None,
                "ratchet_reason": ratchet["reason"],
                "ratchet_live": ratchet["live"],
            })
    return events, dropped


def _decimals(events: list[dict], key: str) -> list[Decimal]:
    found = []
    for event in events:
        if event.get(key) is None:
            continue
        found.append(Decimal(event[key]))
    return found


def summarize(events: list[dict], dropped: list[dict], meta: dict) -> dict:
    scored = [event for event in events if event["shadow"].get("score") is not None]
    scored.sort(key=lambda event: Decimal(event["shadow"]["score"]))
    mid = len(scored) // 2
    low = scored[:mid]
    high = scored[mid:]
    beat = [event for event in events if event["beat_history_6of6"]]
    other = [event for event in events if not event["beat_history_6of6"]]
    run_up = [event for event in events if "run_up_skip" in (event["shadow"].get("flags") or [])]
    quiet = [event for event in events if "run_up_skip" not in (event["shadow"].get("flags") or [])]
    structural = _decimals(events, "structural_return")
    ratchet = _decimals(events, "ratchet_return")
    implied_missing = all("implied_vs_realized" in (event["shadow"].get("missing") or []) for event in events)
    return {
        "source": meta,
        "shadow_is_live": False,
        "ratchet_is_live": False,
        "cost_bps": "10",
        "cost_note": "10 bps is an assumption subtracted from both sides, not a measured spread",
        "events": len(events),
        "names": sorted({event["symbol"] for event in events}),
        "dropped": dropped,
        "implied_vs_realized": "missing on every event" if implied_missing else "present on at least one event",
        "ranking": {
            "high_shadow_n": len(high),
            "high_shadow_mean_5s": _mean(_decimals(high, "forward_5s")),
            "low_shadow_n": len(low),
            "low_shadow_mean_5s": _mean(_decimals(low, "forward_5s")),
            "beat_6of6_n": len(beat),
            "beat_6of6_mean_5s": _mean(_decimals(beat, "forward_5s")),
            "not_6of6_n": len(other),
            "not_6of6_mean_5s": _mean(_decimals(other, "forward_5s")),
            "run_up_n": len(run_up),
            "run_up_mean_5s": _mean(_decimals(run_up, "forward_5s")),
            "no_run_up_n": len(quiet),
            "no_run_up_mean_5s": _mean(_decimals(quiet, "forward_5s")),
        },
        "exits": {
            "structural_n": len(structural),
            "structural_mean": _mean(structural),
            "structural_mean_ex_top2": _without_largest(structural),
            "ratchet_n": len(ratchet),
            "ratchet_mean": _mean(ratchet),
            "ratchet_mean_ex_top2": _without_largest(ratchet),
            "note": "The ratchet is shadow. The structural path is the 7% line, the midpoint of the 6-8% band, used only in this replay.",
        },
        "promote_shadow_rank": False,
        "promote_ratchet": False,
        "why_not": (
            "This sample is nine mega-caps, not the high-cap calendar, and events on the same "
            "name share one tape. SHADOW.md says this sample cannot promote either rule."
        ),
    }


def evaluate(bars_path: Path, earnings_path: Path) -> dict:
    bars, bar_doc = load_bars(bars_path)
    earnings, earn_doc = load_earnings(earnings_path)
    market = {}
    for day, bar in (bars.get("SPY") or {}).items():
        if bar.get("interpolated") is True:
            continue
        market[day] = {"close": bar.get("close"), "high": bar.get("high"), "volume": bar.get("volume")}
    events, dropped = build_events(bars, earnings, market or None)
    for event in events:
        if event["ratchet_live"]:
            raise RuntimeError("ratchet replay reported itself as live")
        if event["symbol"] in BLOCKED:
            raise RuntimeError("PLTR entered the replay")
    return {
        "summary": summarize(events, dropped, {
            "bars": bar_doc.get("source"),
            "bars_fetched_on": bar_doc.get("fetched_on"),
            "earnings": earn_doc.get("source"),
            "earnings_fetched_on": earn_doc.get("fetched_on"),
            "adjustment": bar_doc.get("adjustment"),
            "bounds": bar_doc.get("bounds"),
        }),
        "events": events,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Replay shadow rank and shadow exits on saved bars.")
    parser.add_argument("--bars", type=Path, default=HERE / "robinhood_day_bars.json")
    parser.add_argument("--earnings", type=Path, default=HERE / "robinhood_earnings.json")
    parser.add_argument("--events", action="store_true", help="print each event as well as the summary")
    args = parser.parse_args(argv)
    if not args.bars.exists() or not args.earnings.exists():
        print(json.dumps({
            "error": "saved bars are not in the tree",
            "bars": str(args.bars),
            "earnings": str(args.earnings),
        }))
        return 1
    out = evaluate(args.bars, args.earnings)
    payload = out if args.events else out["summary"]
    print(json.dumps(payload, indent=2, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
