#!/usr/bin/env python3
"""Real-data ATR trailing-stop & breakeven-delay replay on closed trades.

Simulates alternative exit rules from the EXACT same entries, quantities, and
initial structural lines on real daily OHLCV bars (zero invented prices, zero
lookahead):

  - Baseline (Actual realized): real closed-trade P/L, WR, avg win/loss, PF.
  - Variant A (2.5x ATR trail, BE only after +1.5R): holds initial structural
    line until high reaches >= entry + 1.5R, then trails monotonically at
    max(entry, highest_close - 2.5 * ATR14).
  - Variant B (3.0x ATR trail, BE only after +2.0R): wider 3.0x ATR trail and
    breakeven delayed until +2.0R so right-tail winners can run.
  - Variant C (Variant A + 50% open scale-out on >+20% overnight gap): tests
    the JBL lesson — locks half at the RTH open when a stock gaps >+20% vs the
    prior close before the trailing stop can act.

Dependency-free (Python stdlib only). Never places orders. Never touches PLTR.
"""
from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from typing import Any

RESTRICTED_SYMBOLS = frozenset({"PLTR"})
DEFAULT_HOLD_SESSIONS = 30
DEFAULT_ATR_PERIOD = 14


@dataclass(frozen=True)
class ExitVariant:
    key: str
    label: str
    atr_mult: float
    be_trigger_r: float
    gap_scale_out_pct: float | None = None
    gap_scale_out_frac: float = 0.50
    hold_sessions: int = DEFAULT_HOLD_SESSIONS


VARIANTS: tuple[ExitVariant, ...] = (
    ExitVariant(
        key="variant_a_atr25_be15r",
        label="Variant A: 2.5x ATR trail, BE after +1.5R",
        atr_mult=2.5,
        be_trigger_r=1.5,
    ),
    ExitVariant(
        key="variant_b_atr30_be20r",
        label="Variant B: 3.0x ATR trail, BE after +2.0R",
        atr_mult=3.0,
        be_trigger_r=2.0,
    ),
    ExitVariant(
        key="variant_c_atr25_be15r_gap20half",
        label="Variant C: Variant A + 50% open scale-out on >+20% gap",
        atr_mult=2.5,
        be_trigger_r=1.5,
        gap_scale_out_pct=0.20,
        gap_scale_out_frac=0.50,
    ),
)


def compute_atr_series(bars: list[dict[str, Any]], period: int = DEFAULT_ATR_PERIOD) -> dict[str, float]:
    """Compute Wilder ATR(period) keyed by bar date (strictly causal: uses bars <= date)."""
    sorted_bars = sorted(bars, key=lambda b: str(b["date"]))
    if len(sorted_bars) < period + 1:
        return {}
    trs: list[tuple[str, float]] = []
    for i in range(1, len(sorted_bars)):
        cur = sorted_bars[i]
        prev_c = float(sorted_bars[i - 1]["close"])
        h = float(cur["high"])
        l = float(cur["low"])
        tr = max(h - l, abs(h - prev_c), abs(l - prev_c))
        trs.append((str(cur["date"]), tr))
    out: dict[str, float] = {}
    atr = sum(x[1] for x in trs[:period]) / period
    out[trs[period - 1][0]] = atr
    for d, tr in trs[period:]:
        atr = ((period - 1) * atr + tr) / period
        out[d] = atr
    return out


def simulate_trade(
    trade: dict[str, Any],
    bars: list[dict[str, Any]],
    variant: ExitVariant,
    *,
    atr_period: int = DEFAULT_ATR_PERIOD,
) -> dict[str, Any]:
    """Replay a single trade under variant using real daily OHLC bars."""
    symbol = str(trade["symbol"]).upper()
    if symbol in RESTRICTED_SYMBOLS:
        raise ValueError(f"Restricted symbol {symbol} is not permitted in replay")

    entry_date = str(trade["opened_at"])[:10]
    actual_exit_date = str(trade.get("closed_at") or "")[:10]
    entry_px = float(trade["entry_price"])
    qty = float(trade["quantity"])
    cost = float(trade.get("cost") or (entry_px * qty))
    init_stop = float(trade["initial_line"])
    if init_stop >= entry_px or init_stop <= 0:
        init_stop = round(entry_px * 0.93, 4)

    r_unit = entry_px - init_stop
    sorted_bars = sorted(bars, key=lambda b: str(b["date"]))
    atr_map = compute_atr_series(sorted_bars, period=atr_period)

    entry_idx: int | None = None
    for idx, b in enumerate(sorted_bars):
        if str(b["date"]) >= entry_date:
            entry_idx = idx
            break

    if entry_idx is None:
        return {
            "id": trade.get("id"),
            "symbol": symbol,
            "opened_at": entry_date,
            "status": "missing_bars",
            "entry_price": entry_px,
            "quantity": qty,
            "cost": cost,
            "pnl": 0.0,
            "return_pct": 0.0,
            "fills": [],
            "exit_reason": "missing_bars",
            "sessions_held": 0,
        }

    remaining_qty = qty
    active_stop = init_stop
    be_active = False
    gap_scaled = False
    highest_high = entry_px
    highest_close = entry_px
    fills: list[dict[str, Any]] = []
    sessions = 0
    exit_reason = "open"
    exit_date = entry_date

    end_idx = min(len(sorted_bars), entry_idx + variant.hold_sessions)
    for i in range(entry_idx, end_idx):
        bar = sorted_bars[i]
        d = str(bar["date"])
        o = float(bar["open"])
        h = float(bar["high"])
        l = float(bar["low"])
        c = float(bar["close"])
        prev_c = float(sorted_bars[i - 1]["close"]) if i > 0 else entry_px
        atr14 = atr_map.get(d)
        is_entry_day = (d == entry_date)
        sessions += 1

        if remaining_qty <= 1e-9:
            break

        # 1) Optional >+20% overnight gap scale-out at the open (Variant C)
        if (
            not is_entry_day
            and variant.gap_scale_out_pct is not None
            and not gap_scaled
            and prev_c > 0
            and (o - prev_c) / prev_c > variant.gap_scale_out_pct
        ):
            sell_qty = remaining_qty * variant.gap_scale_out_frac
            fills.append({
                "date": d,
                "qty": round(sell_qty, 6),
                "price": round(o, 4),
                "reason": "gap_open_scale_out_50pct",
            })
            remaining_qty -= sell_qty
            gap_scaled = True

        # 2) Stop check using active_stop determined BEFORE today's session (zero lookahead)
        stopped = False
        if is_entry_day:
            if actual_exit_date == entry_date and l <= active_stop:
                fill_px = active_stop if o > active_stop else o
                fills.append({"date": d, "qty": round(remaining_qty, 6), "price": round(fill_px, 4), "reason": "same_day_initial_stop"})
                remaining_qty = 0.0
                exit_reason = "same_day_initial_stop"
                exit_date = d
                stopped = True
            elif c <= active_stop:
                fills.append({"date": d, "qty": round(remaining_qty, 6), "price": round(c, 4), "reason": "entry_day_close_stop"})
                remaining_qty = 0.0
                exit_reason = "entry_day_close_stop"
                exit_date = d
                stopped = True
        else:
            if o <= active_stop:
                reason = "atr_trail_gap_open" if be_active else "initial_stop_gap_open"
                fills.append({"date": d, "qty": round(remaining_qty, 6), "price": round(o, 4), "reason": reason})
                remaining_qty = 0.0
                exit_reason = reason
                exit_date = d
                stopped = True
            elif l <= active_stop:
                reason = "atr_trail_stop" if be_active else "initial_stop"
                fills.append({"date": d, "qty": round(remaining_qty, 6), "price": round(active_stop, 4), "reason": reason})
                remaining_qty = 0.0
                exit_reason = reason
                exit_date = d
                stopped = True

        if stopped:
            break

        # 3) End-of-day stop update for NEXT session (strictly causal)
        highest_high = max(highest_high, h)
        highest_close = max(highest_close, c)
        max_r = (highest_high - entry_px) / r_unit if r_unit > 0 else 0.0
        if max_r >= variant.be_trigger_r:
            be_active = True
            trail_candidates = [active_stop, entry_px]
            if atr14 is not None and atr14 > 0:
                trail_candidates.append(highest_close - variant.atr_mult * atr14)
            active_stop = round(max(trail_candidates), 4)

    # 4) Time stop (30 trading days) or end-of-available-data mark
    if remaining_qty > 1e-9:
        last_bar = sorted_bars[end_idx - 1]
        exit_date = str(last_bar["date"])
        exit_reason = "time_stop_30d" if (end_idx - entry_idx) >= variant.hold_sessions else "mark_to_market_end"
        fills.append({
            "date": exit_date,
            "qty": round(remaining_qty, 6),
            "price": round(float(last_bar["close"]), 4),
            "reason": exit_reason,
        })
        remaining_qty = 0.0

    proceeds = sum(f["qty"] * f["price"] for f in fills)
    pnl = proceeds - cost
    ret_pct = (pnl / cost * 100.0) if cost > 0 else 0.0
    blended_exit = (proceeds / qty) if qty > 0 else 0.0
    return {
        "id": trade.get("id"),
        "symbol": symbol,
        "opened_at": entry_date,
        "closed_at": exit_date,
        "status": "ok",
        "entry_price": round(entry_px, 4),
        "initial_line": round(init_stop, 4),
        "final_stop": round(active_stop, 4),
        "exit_price": round(blended_exit, 4),
        "quantity": round(qty, 6),
        "cost": round(cost, 2),
        "proceeds": round(proceeds, 2),
        "pnl": round(pnl, 2),
        "return_pct": round(ret_pct, 2),
        "be_activated": be_active,
        "gap_scaled": gap_scaled,
        "exit_reason": exit_reason,
        "sessions_held": sessions,
        "fills": fills,
    }


def summarize_results(rows: list[dict[str, Any]], *, pnl_key: str = "pnl", cost_key: str = "cost") -> dict[str, Any]:
    """Compute portfolio replay stats (net P/L, WR, avg win %, avg loss %, profit factor, MDD)."""
    n = len(rows)
    if n == 0:
        return {"n": 0, "total_pnl_usd": 0.0, "win_rate_pct": 0.0, "avg_win_pct": 0.0, "avg_loss_pct": 0.0, "profit_factor": 0.0}

    total_pnl = 0.0
    gross_win = 0.0
    gross_loss = 0.0
    win_pcts: list[float] = []
    loss_pcts: list[float] = []

    ordered = sorted(rows, key=lambda r: (str(r.get("closed_at") or ""), str(r.get("opened_at") or "")))
    cum = 0.0
    peak = 0.0
    max_dd_usd = 0.0
    equity_curve: list[dict[str, Any]] = []

    for r in ordered:
        pnl = float(r[pnl_key])
        cost = float(r[cost_key])
        ret_pct = (pnl / cost * 100.0) if cost > 0 else 0.0
        total_pnl += pnl
        if pnl > 0:
            gross_win += pnl
            win_pcts.append(ret_pct)
        else:
            gross_loss += abs(pnl)
            loss_pcts.append(ret_pct)
        cum += pnl
        peak = max(peak, cum)
        dd = cum - peak
        max_dd_usd = min(max_dd_usd, dd)
        equity_curve.append({
            "t": str(r.get("closed_at") or r.get("opened_at") or ""),
            "symbol": r.get("symbol"),
            "cum_pnl_usd": round(cum, 2),
            "drawdown_usd": round(dd, 2),
        })

    pf = (gross_win / gross_loss) if gross_loss > 0 else (math.inf if gross_win > 0 else 0.0)
    avg_win = sum(win_pcts) / len(win_pcts) if win_pcts else 0.0
    avg_loss = sum(loss_pcts) / len(loss_pcts) if loss_pcts else 0.0
    payoff = (avg_win / abs(avg_loss)) if avg_loss != 0 else 0.0

    return {
        "n": n,
        "wins": len(win_pcts),
        "losses": len(loss_pcts),
        "win_rate_pct": round((len(win_pcts) / n) * 100.0, 2),
        "total_pnl_usd": round(total_pnl, 2),
        "gross_win_usd": round(gross_win, 2),
        "gross_loss_usd": round(gross_loss, 2),
        "avg_win_pct": round(avg_win, 2),
        "avg_loss_pct": round(avg_loss, 2),
        "payoff_ratio": round(payoff, 2),
        "profit_factor": round(pf, 2) if math.isfinite(pf) else None,
        "max_drawdown_usd": round(max_dd_usd, 2),
        "equity_curve": equity_curve,
    }


def run_replay(dataset: dict[str, Any], variants: tuple[ExitVariant, ...] = VARIANTS) -> dict[str, Any]:
    """Run Baseline + all ATR exit variants on the full dataset."""
    trades = [t for t in dataset.get("trades", []) if str(t.get("symbol", "")).upper() not in RESTRICTED_SYMBOLS]
    bars_by_sym: dict[str, list[dict[str, Any]]] = {
        str(k).upper(): v for k, v in (dataset.get("bars") or {}).items()
    }

    missing_symbols = sorted({str(t["symbol"]).upper() for t in trades if not bars_by_sym.get(str(t["symbol"]).upper())})

    baseline_rows = [
        {
            "id": t.get("id"),
            "symbol": str(t["symbol"]).upper(),
            "opened_at": str(t["opened_at"])[:10],
            "closed_at": str(t["closed_at"])[:10],
            "cost": float(t["cost"]),
            "pnl": float(t["realized_pnl"]),
        }
        for t in trades
    ]
    baseline_summary = summarize_results(baseline_rows)

    variant_outputs: dict[str, Any] = {}
    for v in variants:
        sim_rows = [
            simulate_trade(t, bars_by_sym.get(str(t["symbol"]).upper(), []), v)
            for t in trades
        ]
        summary = summarize_results(sim_rows)
        summary["delta_pnl_vs_baseline_usd"] = round(summary["total_pnl_usd"] - baseline_summary["total_pnl_usd"], 2)
        variant_outputs[v.key] = {
            "label": v.label,
            "params": {
                "atr_mult": v.atr_mult,
                "be_trigger_r": v.be_trigger_r,
                "gap_scale_out_pct": v.gap_scale_out_pct,
                "gap_scale_out_frac": v.gap_scale_out_frac,
                "hold_sessions": v.hold_sessions,
            },
            "summary": summary,
            "trades": sim_rows,
        }

    return {
        "price_source": dataset.get("price_source"),
        "window_start": dataset.get("window_start"),
        "window_end": dataset.get("window_end"),
        "trade_count": len(trades),
        "missing_symbols": missing_symbols,
        "baseline": {
            "label": "Baseline (Actual realized)",
            "summary": baseline_summary,
        },
        "variants": variant_outputs,
    }


def format_comparison_table(report: dict[str, Any]) -> str:
    """Format a compact comparison table across Baseline and all variants."""
    lines = [
        f"ATR Trailing-Stop Replay (n={report['trade_count']}, source={report.get('price_source')}, window={report.get('window_start')}..{report.get('window_end')})",
        f"Missing symbols: {', '.join(report['missing_symbols']) if report['missing_symbols'] else 'NONE'}",
        "",
        f"{'Variant':<56} {'Net P/L':>10} {'Delta':>10} {'WR':>7} {'AvgWin':>8} {'AvgLoss':>8} {'PF':>6} {'MaxDD':>9}",
        "-" * 120,
    ]
    b = report["baseline"]["summary"]
    lines.append(
        f"{report['baseline']['label']:<56} "
        f"${b['total_pnl_usd']:>9.2f} {'—':>10} {b['win_rate_pct']:>6.1f}% "
        f"{b['avg_win_pct']:>+7.2f}% {b['avg_loss_pct']:>+7.2f}% {b['profit_factor']:>6.2f} ${b['max_drawdown_usd']:>8.2f}"
    )
    for v in report["variants"].values():
        s = v["summary"]
        lines.append(
            f"{v['label']:<56} "
            f"${s['total_pnl_usd']:>9.2f} ${s['delta_pnl_vs_baseline_usd']:>+9.2f} {s['win_rate_pct']:>6.1f}% "
            f"{s['avg_win_pct']:>+7.2f}% {s['avg_loss_pct']:>+7.2f}% {s['profit_factor']:>6.2f} ${s['max_drawdown_usd']:>8.2f}"
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Real-data ATR trailing-stop replay on Quantanamo closed trades")
    parser.add_argument("--input", "-i", required=True, help="Path to replay dataset JSON (trades + real daily bars)")
    parser.add_argument("--output", "-o", help="Optional path to write full JSON report")
    parser.add_argument("--format", choices=("table", "json", "both"), default="table")
    args = parser.parse_args(argv)

    with open(args.input, "r", encoding="utf-8") as f:
        dataset = json.load(f)

    report = run_replay(dataset)
    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)

    if args.format == "table":
        print(format_comparison_table(report))
    elif args.format == "json":
        print(json.dumps(report, indent=2))
    else:
        print(format_comparison_table(report))
        print("\n--- JSON ---")
        print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
