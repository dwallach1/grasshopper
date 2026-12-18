#!/usr/bin/env python3
"""Deterministic #82 post-earnings surprise-gap morning scanner (PEAD).

Implements the exact preregistered rule that survived out-of-sample testing in
Supabase strategy_tests.id = 82 (day0_open_chase_large_surprise_gap_v1)
with universe/no-lookahead guardrails from strategy_tests.id = 58
(printer_day0_post_open_entry_vs_preprint_v1):

  - Verified EPS beat: eps_actual > eps_estimate
  - Estimate denominator floor: |eps_estimate| >= 0.05
  - EPS surprise >= +20.0%: (eps_actual - eps_estimate) / |eps_estimate| * 100
  - Day-0 RTH open gap >= +8.0% vs last RTH close prior to print
  - High-cap universe floor (when market_cap supplied): market_cap >= $2B
  - Liquidity / ATR bounds (when daily bars supplied)
  - Red-open / post-open fade rejection: if a live RTH last_price is
    supplied and last_price < day0_open, skip as red_open_or_fade
  - Hard block on restricted symbols (PLTR)
  - Equal-risk sizing bounded by spendable cash (no margin) and max position %
  - Hold horizon: primary day0_rth_close, secondary day1_rth_close

Dependency-free (Python stdlib only). Never places orders.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import asdict, dataclass
from typing import Any, Iterable

RULE_ID = "day0_open_chase_large_surprise_gap_v1"
STRATEGY_TEST_ID = 82
UNIVERSE_REF_TEST_ID = 58

RESTRICTED_SYMBOLS = frozenset({"PLTR"})

# Exact preregistered #82 / #58 thresholds
DEFAULT_MIN_ABS_ESTIMATE = 0.05
DEFAULT_MIN_EPS_SURPRISE_PCT = 20.0
DEFAULT_MIN_OPEN_GAP_PCT = 8.0
DEFAULT_MIN_MARKET_CAP = 2_000_000_000.0
DEFAULT_MIN_AVG_DOLLAR_VOL_20D = 10_000_000.0
DEFAULT_MIN_ATR_PCT = 1.0
DEFAULT_MAX_ATR_PCT = 18.0
DEFAULT_MIN_RVOL = 1.0
DEFAULT_TAPE_CAUTION_SPY_PCT = -2.0

# Structural invalidation & equal-risk sizing defaults
DEFAULT_LINE_FALLBACK_PCT = 0.07
DEFAULT_LINE_MIN_DIST_PCT = 0.03
DEFAULT_LINE_MAX_DIST_PCT = 0.10
DEFAULT_LINE_ATR_MULT = 1.5
DEFAULT_RISK_PCT_NAV = 0.0075
DEFAULT_MAX_POS_PCT_NAV = 0.15


@dataclass(frozen=True)
class ScannerConfig:
    min_abs_estimate: float = DEFAULT_MIN_ABS_ESTIMATE
    min_eps_surprise_pct: float = DEFAULT_MIN_EPS_SURPRISE_PCT
    min_open_gap_pct: float = DEFAULT_MIN_OPEN_GAP_PCT
    min_market_cap: float = DEFAULT_MIN_MARKET_CAP
    min_avg_dollar_vol_20d: float = DEFAULT_MIN_AVG_DOLLAR_VOL_20D
    min_atr_pct: float = DEFAULT_MIN_ATR_PCT
    max_atr_pct: float = DEFAULT_MAX_ATR_PCT
    min_rvol: float = DEFAULT_MIN_RVOL
    tape_caution_spy_pct: float = DEFAULT_TAPE_CAUTION_SPY_PCT
    strict_tape: bool = False
    risk_pct_nav: float = DEFAULT_RISK_PCT_NAV
    max_pos_pct_nav: float = DEFAULT_MAX_POS_PCT_NAV
    line_atr_mult: float = DEFAULT_LINE_ATR_MULT
    line_fallback_pct: float = DEFAULT_LINE_FALLBACK_PCT
    line_min_dist_pct: float = DEFAULT_LINE_MIN_DIST_PCT
    line_max_dist_pct: float = DEFAULT_LINE_MAX_DIST_PCT


def _to_float(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return num


def compute_atr(bars: list[dict[str, Any]], period: int = 14) -> float | None:
    """Compute Wilder ATR(period) from chronological daily OHLC bars (zero lookahead)."""
    clean: list[tuple[float, float, float]] = []
    for b in bars:
        h = _to_float(b.get("high", b.get("high_price")))
        l = _to_float(b.get("low", b.get("low_price")))
        c = _to_float(b.get("close", b.get("close_price")))
        v = _to_float(b.get("volume"))
        if h is None or l is None or c is None:
            continue
        if v is not None and v <= 0:
            continue
        clean.append((h, l, c))
    if len(clean) < period + 1:
        return None
    trs: list[float] = []
    for i in range(1, len(clean)):
        h, l, _ = clean[i]
        prev_c = clean[i - 1][2]
        tr = max(h - l, abs(h - prev_c), abs(l - prev_c))
        trs.append(tr)
    atr = sum(trs[:period]) / period
    for tr in trs[period:]:
        atr = ((period - 1) * atr + tr) / period
    return atr


def compute_volume_stats(bars: list[dict[str, Any]], window: int = 20) -> tuple[float | None, float | None]:
    """Return (avg_volume_20d, avg_dollar_volume_20d) over trailing completed bars."""
    vols: list[float] = []
    dvols: list[float] = []
    for b in bars:
        v = _to_float(b.get("volume"))
        c = _to_float(b.get("close", b.get("close_price")))
        if v is None or v <= 0 or c is None or c <= 0:
            continue
        vols.append(v)
        dvols.append(v * c)
    if not vols:
        return None, None
    tail_v = vols[-window:]
    tail_dv = dvols[-window:]
    return sum(tail_v) / len(tail_v), sum(tail_dv) / len(tail_dv)


def compute_structural_line(
    *,
    day0_open: float,
    prev_close: float,
    atr14: float | None,
    explicit_line: float | None = None,
    config: ScannerConfig = ScannerConfig(),
) -> tuple[float, str]:
    """Determine deterministic structural invalidation line strictly below day0_open."""
    min_line = day0_open * (1.0 - config.line_max_dist_pct)
    max_line = day0_open * (1.0 - config.line_min_dist_pct)

    if explicit_line is not None and 0 < explicit_line < day0_open:
        return round(explicit_line, 4), "explicit"

    if atr14 is not None and atr14 > 0:
        atr_line = day0_open - config.line_atr_mult * atr14
        gap_quarter = prev_close + 0.25 * max(0.0, day0_open - prev_close)
        raw = max(atr_line, min(gap_quarter, max_line))
        clamped = min(max(raw, min_line), max_line)
        return round(clamped, 4), "atr_gap_structural"

    fallback = day0_open * (1.0 - config.line_fallback_pct)
    return round(fallback, 4), "default_7pct"


def compute_equal_risk_size(
    *,
    entry_price: float,
    invalidation_line: float,
    nav: float,
    cash: float,
    buying_power: float | None = None,
    risk_pct_nav: float = DEFAULT_RISK_PCT_NAV,
    max_pos_pct_nav: float = DEFAULT_MAX_POS_PCT_NAV,
    tape_scale: float = 1.0,
) -> dict[str, float]:
    """Equal-risk sizing: risk_dollars / (entry - line), capped by max_pos_pct and cash (no margin)."""
    spendable = max(0.0, cash if buying_power is None else min(cash, buying_power))
    stop_dist = entry_price - invalidation_line
    if entry_price <= 0 or stop_dist <= 0 or nav <= 0 or spendable <= 0 or tape_scale <= 0:
        return {
            "shares": 0.0,
            "notional_usd": 0.0,
            "risk_dollars": 0.0,
            "risk_pct_nav": 0.0,
            "stop_dist_pct": 0.0,
        }
    target_risk = nav * risk_pct_nav * tape_scale
    raw_shares = target_risk / stop_dist
    raw_notional = raw_shares * entry_price
    max_notional = min(nav * max_pos_pct_nav * tape_scale, spendable)
    notional = min(raw_notional, max_notional)
    shares = notional / entry_price
    actual_risk = shares * stop_dist
    return {
        "shares": round(shares, 6),
        "notional_usd": round(notional, 2),
        "risk_dollars": round(actual_risk, 2),
        "risk_pct_nav": round((actual_risk / nav) * 100.0, 4),
        "stop_dist_pct": round((stop_dist / entry_price) * 100.0, 4),
    }


def score_candidate(
    cand: dict[str, Any],
    *,
    nav: float,
    cash: float,
    buying_power: float | None = None,
    spy_day0_ret_pct: float | None = None,
    config: ScannerConfig = ScannerConfig(),
) -> dict[str, Any]:
    """Evaluate a single earnings candidate against the exact #82 rule."""
    symbol = str(cand.get("symbol", "")).strip().upper()
    reasons: list[str] = []
    warnings: list[str] = []

    if not symbol:
        return {"symbol": "", "decision": "skip", "reasons": ["missing_symbol"], "rank_score": 0.0}

    if symbol in RESTRICTED_SYMBOLS:
        return {
            "symbol": symbol,
            "decision": "skip",
            "reasons": ["restricted_symbol"],
            "warnings": [],
            "rank_score": 0.0,
        }

    eps_actual = _to_float(cand.get("eps_actual"))
    eps_estimate = _to_float(cand.get("eps_estimate"))
    prev_close = _to_float(cand.get("prev_close"))
    day0_open = _to_float(cand.get("day0_open"))
    last_price = _to_float(cand.get("last_price"))
    market_cap = _to_float(cand.get("market_cap"))
    day0_volume = _to_float(cand.get("day0_volume"))
    explicit_line = _to_float(cand.get("structural_line"))
    bars = cand.get("bars") if isinstance(cand.get("bars"), list) else []

    if eps_actual is None or eps_estimate is None:
        reasons.append("missing_eps")
        surprise_pct = None
    elif abs(eps_estimate) < config.min_abs_estimate:
        reasons.append("tiny_estimate")
        surprise_pct = ((eps_actual - eps_estimate) / abs(eps_estimate)) * 100.0 if eps_estimate != 0 else None
    elif eps_actual <= eps_estimate:
        reasons.append("not_beat")
        surprise_pct = ((eps_actual - eps_estimate) / abs(eps_estimate)) * 100.0
    else:
        surprise_pct = ((eps_actual - eps_estimate) / abs(eps_estimate)) * 100.0
        if surprise_pct < config.min_eps_surprise_pct:
            reasons.append("surprise_below_20pct")

    if prev_close is None or prev_close <= 0 or day0_open is None or day0_open <= 0:
        reasons.append("missing_price")
        gap_pct = None
    else:
        gap_pct = ((day0_open - prev_close) / prev_close) * 100.0
        if day0_open <= prev_close:
            reasons.append("red_open_or_fade")
        elif gap_pct < config.min_open_gap_pct:
            reasons.append("gap_below_8pct")

    # Post-open fade check when live RTH quote is supplied
    if last_price is not None and day0_open is not None and last_price < day0_open:
        if "red_open_or_fade" not in reasons:
            reasons.append("red_open_or_fade")

    # High-cap universe guardrail from #58 / #82
    if market_cap is not None and market_cap < config.min_market_cap:
        reasons.append("market_cap_below_2b")
    elif market_cap is None:
        warnings.append("market_cap_missing")

    # Bar-derived liquidity, 14d ATR, and RVOL
    atr14 = compute_atr(bars, period=14) if bars else _to_float(cand.get("atr14"))
    atr_pct = (atr14 / day0_open * 100.0) if (atr14 is not None and day0_open and day0_open > 0) else None
    avg_vol_20d, avg_dvol_20d = compute_volume_stats(bars, window=20)
    if avg_vol_20d is None:
        avg_vol_20d = _to_float(cand.get("avg_volume_20d"))
    if avg_dvol_20d is None and avg_vol_20d is not None and prev_close is not None:
        avg_dvol_20d = avg_vol_20d * prev_close

    if avg_dvol_20d is not None and avg_dvol_20d < config.min_avg_dollar_vol_20d:
        reasons.append("illiquid_dollar_vol")

    if atr_pct is not None:
        if atr_pct < config.min_atr_pct:
            reasons.append("atr_below_min")
        elif atr_pct > config.max_atr_pct:
            reasons.append("atr_above_max")

    rvol = (day0_volume / avg_vol_20d) if (day0_volume is not None and avg_vol_20d and avg_vol_20d > 0) else _to_float(cand.get("rvol"))
    if rvol is not None and rvol < config.min_rvol:
        reasons.append("rvol_below_min")

    # Tape regime sensitivity from #82 (SPY day-0 <= -2%)
    tape_scale = 1.0
    if spy_day0_ret_pct is not None and spy_day0_ret_pct <= config.tape_caution_spy_pct:
        warnings.append("tape_regime_caution_spy_le_neg2pct")
        if config.strict_tape:
            reasons.append("tape_regime_block")
        else:
            tape_scale = 0.5

    if reasons:
        return {
            "symbol": symbol,
            "decision": "skip",
            "reasons": reasons,
            "warnings": warnings,
            "eps_surprise_pct": round(surprise_pct, 2) if surprise_pct is not None else None,
            "open_gap_pct": round(gap_pct, 2) if gap_pct is not None else None,
            "atr14": round(atr14, 4) if atr14 is not None else None,
            "atr_pct": round(atr_pct, 2) if atr_pct is not None else None,
            "rvol": round(rvol, 2) if rvol is not None else None,
            "rank_score": 0.0,
        }

    assert day0_open is not None and prev_close is not None and surprise_pct is not None and gap_pct is not None
    entry_price = last_price if (last_price is not None and last_price >= day0_open) else day0_open
    line, line_source = compute_structural_line(
        day0_open=day0_open,
        prev_close=prev_close,
        atr14=atr14,
        explicit_line=explicit_line,
        config=config,
    )
    sizing = compute_equal_risk_size(
        entry_price=entry_price,
        invalidation_line=line,
        nav=nav,
        cash=cash,
        buying_power=buying_power,
        risk_pct_nav=config.risk_pct_nav,
        max_pos_pct_nav=config.max_pos_pct_nav,
        tape_scale=tape_scale,
    )
    if sizing["shares"] <= 0:
        return {
            "symbol": symbol,
            "decision": "skip",
            "reasons": ["insufficient_cash_or_zero_size"],
            "warnings": warnings,
            "eps_surprise_pct": round(surprise_pct, 2),
            "open_gap_pct": round(gap_pct, 2),
            "rank_score": 0.0,
        }

    # Transparent deterministic rank score anchored on #82 sensitivities:
    # surprise >= 50% (+1.71% IS, +2.63% OOS), gap >= 15% (+4.55% OOS), plus RVOL thrust.
    capped_surprise = min(surprise_pct, 200.0)
    capped_gap = min(gap_pct, 60.0)
    rvol_component = min(rvol, 10.0) * 3.0 if rvol is not None else 0.0
    surprise_bonus = 15.0 if surprise_pct >= 50.0 else 0.0
    gap_bonus = 10.0 if gap_pct >= 15.0 else 0.0
    rank_score = round(capped_surprise * 0.45 + capped_gap * 1.2 + rvol_component + surprise_bonus + gap_bonus, 3)

    return {
        "symbol": symbol,
        "decision": "enter",
        "reasons": [],
        "warnings": warnings,
        "timing": cand.get("timing"),
        "eps_actual": eps_actual,
        "eps_estimate": eps_estimate,
        "eps_surprise_pct": round(surprise_pct, 2),
        "prev_close": round(prev_close, 4),
        "day0_open": round(day0_open, 4),
        "entry_price": round(entry_price, 4),
        "open_gap_pct": round(gap_pct, 2),
        "atr14": round(atr14, 4) if atr14 is not None else None,
        "atr_pct": round(atr_pct, 2) if atr_pct is not None else None,
        "avg_dollar_vol_20d": round(avg_dvol_20d, 2) if avg_dvol_20d is not None else None,
        "rvol": round(rvol, 2) if rvol is not None else None,
        "invalidation_line": line,
        "invalidation_source": line_source,
        "hold_horizon": {
            "primary": "day0_rth_close",
            "secondary": "day1_rth_close",
            "cost_assumption_rt_pct": 0.10,
        },
        "sizing": sizing,
        "rank_score": rank_score,
    }


def scan_candidates(
    payload: dict[str, Any],
    *,
    config: ScannerConfig | None = None,
) -> dict[str, Any]:
    """Scan a full morning earnings payload and return ranked enter/skip output."""
    cfg = config or ScannerConfig()
    account = payload.get("account") or {}
    nav = _to_float(account.get("nav")) or 0.0
    cash = _to_float(account.get("cash")) or 0.0
    buying_power = _to_float(account.get("buying_power"))
    spy_day0_ret_pct = _to_float(payload.get("spy_day0_ret_pct"))
    raw_candidates: Iterable[dict[str, Any]] = payload.get("candidates") or []

    enters: list[dict[str, Any]] = []
    skips: list[dict[str, Any]] = []

    for cand in raw_candidates:
        result = score_candidate(
            cand,
            nav=nav,
            cash=cash,
            buying_power=buying_power,
            spy_day0_ret_pct=spy_day0_ret_pct,
            config=cfg,
        )
        if result["decision"] == "enter":
            enters.append(result)
        else:
            skips.append(result)

    enters.sort(key=lambda r: (-float(r["rank_score"]), str(r["symbol"])))
    for idx, row in enumerate(enters, start=1):
        row["rank"] = idx

    skips.sort(key=lambda r: str(r["symbol"]))

    return {
        "rule_id": RULE_ID,
        "strategy_test_id": STRATEGY_TEST_ID,
        "universe_ref_test_id": UNIVERSE_REF_TEST_ID,
        "as_of": payload.get("as_of"),
        "spy_day0_ret_pct": spy_day0_ret_pct,
        "config": asdict(cfg),
        "summary": {
            "total_candidates": len(enters) + len(skips),
            "enter_count": len(enters),
            "skip_count": len(skips),
            "total_proposed_notional_usd": round(sum(r["sizing"]["notional_usd"] for r in enters), 2),
            "total_proposed_risk_usd": round(sum(r["sizing"]["risk_dollars"] for r in enters), 2),
        },
        "enter": enters,
        "skip": skips,
    }


def format_human_summary(result: dict[str, Any]) -> str:
    """Format scan result into a compact operator-readable report."""
    s = result["summary"]
    lines = [
        f"PEAD Scanner ({result['rule_id']} / strategy_tests #{result['strategy_test_id']})",
        f"As of: {result.get('as_of') or 'n/a'} | Candidates: {s['total_candidates']} | Enter: {s['enter_count']} | Skip: {s['skip_count']}",
    ]
    if result.get("spy_day0_ret_pct") is not None:
        lines.append(f"SPY day-0 return: {result['spy_day0_ret_pct']:+.2f}%")
    if result["enter"]:
        lines.append("")
        lines.append("ENTER (ranked):")
        for r in result["enter"]:
            sz = r["sizing"]
            rvol_s = f"{r['rvol']:.1f}x" if r.get("rvol") is not None else "n/a"
            lines.append(
                f"  #{r['rank']} {r['symbol']:<6} score={r['rank_score']:>6.1f} "
                f"surp=+{r['eps_surprise_pct']:.1f}% gap=+{r['open_gap_pct']:.1f}% rvol={rvol_s} "
                f"entry={r['entry_price']:.2f} line={r['invalidation_line']:.2f} "
                f"size=${sz['notional_usd']:.2f} ({sz['shares']:.3f} sh, risk=${sz['risk_dollars']:.2f})"
            )
    else:
        lines.append("")
        lines.append("ENTER: none")
    if result["skip"]:
        lines.append("")
        lines.append("SKIP:")
        for r in result["skip"]:
            lines.append(f"  {r['symbol']:<6} reasons={','.join(r['reasons'])}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Deterministic #82 PEAD morning scanner")
    parser.add_argument("--input", "-i", help="Path to JSON input payload (defaults to stdin)")
    parser.add_argument("--format", choices=("json", "text", "both"), default="json")
    parser.add_argument("--strict-tape", action="store_true", help="Skip all entries if SPY day-0 <= -2%")
    parser.add_argument("--risk-pct-nav", type=float, default=DEFAULT_RISK_PCT_NAV)
    parser.add_argument("--max-pos-pct-nav", type=float, default=DEFAULT_MAX_POS_PCT_NAV)
    args = parser.parse_args(argv)

    raw = sys.stdin.read() if not args.input else open(args.input, "r", encoding="utf-8").read()
    payload = json.loads(raw)
    cfg = ScannerConfig(
        strict_tape=args.strict_tape,
        risk_pct_nav=args.risk_pct_nav,
        max_pos_pct_nav=args.max_pos_pct_nav,
    )
    out = scan_candidates(payload, config=cfg)

    if args.format == "json":
        print(json.dumps(out, indent=2))
    elif args.format == "text":
        print(format_human_summary(out))
    else:
        print(format_human_summary(out))
        print("\n--- JSON ---")
        print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
