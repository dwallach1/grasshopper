#!/usr/bin/env python3
"""Shadow score for an earnings-sheet row. It does not change the live order.

The nightly sheet still sorts on beat_history_6of6, then a complete history,
then crash_dump_am, then quality_drawdown. This score is a second number on
the same row so a later replay can compare it with that order. A missing
input stays missing. Nothing here is a price, and nothing here places an order.

Points, when the input is present:

- beat_rate: (beats / compared - 0.5) * 2, and only when at least 4 quarters
  have both an EPS and an estimate. 6/6 is +1. 0/6 is -1.
- off_52w: +0.5 at least 30% under the high, -0.5 within 5% of the high, else 0.
- run_up: -0.75 when the prior regular session rose 8% or more, else 0.
- liquidity: -0.5 when the median dollar volume of the last 20 sessions is
  under $20 million, else 0. Fewer than 10 priced sessions stays missing.
- implied_vs_realized: median of realized/implied on prior prints. -0.25 above
  1.5, +0.25 under 0.5, else 0. Fewer than 2 paired prints stays missing.
- regime: -0.25 when the market proxy's 20-session return into the prior
  session is -8% or worse, else 0.

PLTR is refused. It is not scored and it is not a candidate.
"""
from __future__ import annotations

import os
import sys
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

RUN_UP = Decimal("0.08")
THIN_DOLLAR = Decimal("20000000")
OFF_DEEP = Decimal("0.30")
OFF_NEAR = Decimal("0.05")
RISK_OFF = Decimal("-0.08")
IMPLIED_WIDE = Decimal("1.5")
IMPLIED_QUIET = Decimal("0.5")
BEAT_MIN = 4
LIQUIDITY_SESSIONS = 20
LIQUIDITY_MIN = 10
BLOCKED = frozenset({"PLTR"})
SIX = Decimal("0.000001")


def _calendar():
    here = os.path.dirname(os.path.abspath(__file__))
    if here not in sys.path:
        sys.path.insert(0, here)
    import pass_marks
    return pass_marks


def _q(number: Decimal) -> str:
    text = format(number.quantize(SIX, rounding=ROUND_HALF_UP), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def _decimal(value) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except Exception:
        return None
    if not number.is_finite():
        return None
    return number


def prior_session(day: date) -> date | None:
    cursor = day
    for _ in range(14):
        cursor -= timedelta(days=1)
        if _calendar().session_close_at(cursor) is not None:
            return cursor
    return None


def _walk_back(day: date, steps: int) -> date | None:
    cursor = day
    for _ in range(steps):
        cursor = prior_session(cursor)
        if cursor is None:
            return None
    return cursor


def median_dollar_volume(bars: dict | None, report_date: date, *, sessions: int = LIQUIDITY_SESSIONS,
                         minimum: int = LIQUIDITY_MIN) -> Decimal | None:
    """Median close*volume over the sessions ending the day before the report."""
    if not isinstance(bars, dict):
        return None
    cursor = prior_session(report_date)
    samples = []
    for _ in range(sessions):
        if cursor is None:
            break
        bar = bars.get(cursor)
        if isinstance(bar, dict):
            close = _decimal(bar.get("close"))
            volume = _decimal(bar.get("volume"))
            if close is not None and volume is not None and close > 0 and volume > 0:
                samples.append(close * volume)
        cursor = prior_session(cursor)
    if len(samples) < minimum:
        return None
    samples.sort()
    mid = len(samples) // 2
    if len(samples) % 2:
        return samples[mid]
    return (samples[mid - 1] + samples[mid]) / 2


def trailing_return(bars: dict | None, as_of: date, *, sessions: int = LIQUIDITY_SESSIONS) -> Decimal | None:
    """Close-to-close from `sessions` before as_of through as_of. Missing bars stay missing."""
    if not isinstance(bars, dict) or as_of not in bars:
        return None
    later = _decimal(bars[as_of].get("close")) if isinstance(bars.get(as_of), dict) else None
    earlier_day = _walk_back(as_of, sessions)
    if later is None or earlier_day is None or earlier_day not in bars:
        return None
    earlier_bar = bars[earlier_day]
    earlier = _decimal(earlier_bar.get("close")) if isinstance(earlier_bar, dict) else None
    if earlier is None or earlier <= 0:
        return None
    return (later - earlier) / earlier


def implied_realized_ratio(rows) -> Decimal | None:
    """Median realized/implied. One paired print is not a history."""
    if not isinstance(rows, list):
        return None
    ratios = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        implied = _decimal(row.get("implied"))
        realized = _decimal(row.get("realized"))
        if implied is None or realized is None or implied <= 0 or realized < 0:
            continue
        ratios.append(realized / implied)
    if len(ratios) < 2:
        return None
    ratios.sort()
    mid = len(ratios) // 2
    if len(ratios) % 2:
        return ratios[mid]
    return (ratios[mid - 1] + ratios[mid]) / 2


def _part(name: str, points: Decimal, detail: str) -> dict:
    return {"name": name, "points": _q(points), "detail": detail}


def score_row(*, symbol: str = "", beats=None, compared=None, off_52w=None, prior_rth=None,
              dollar_volume=None, implied_ratio=None, market_return=None) -> dict:
    """One shadow score. The live sheet order does not read it."""
    symbol = str(symbol or "").upper()
    base = {
        "mode": "shadow",
        "live": False,
        "rule": "shadow-rank-v1",
        "score": None,
        "breakdown": [],
        "missing": [],
        "flags": [],
    }
    if symbol in BLOCKED:
        base["refused"] = "PLTR"
        base["missing"] = ["refused"]
        return base
    parts = []
    missing = []
    flags = []
    total = Decimal("0")
    present = 0

    beat_count = beats if isinstance(beats, int) else None
    compared_count = compared if isinstance(compared, int) else None
    if beat_count is None or compared_count is None or compared_count < BEAT_MIN:
        missing.append("beat_rate")
    else:
        rate = Decimal(beat_count) / Decimal(compared_count)
        points = (rate - Decimal("0.5")) * 2
        parts.append(_part("beat_rate", points, f"{beat_count}/{compared_count}"))
        total += points
        present += 1

    off = _decimal(off_52w)
    if off is None:
        missing.append("off_52w")
    else:
        if off >= OFF_DEEP:
            points = Decimal("0.5")
            flags.append("quality_drawdown_shadow")
            detail = f"{_q(off)} at least 30% under the high"
        elif off <= OFF_NEAR:
            points = Decimal("-0.5")
            flags.append("near_high")
            detail = f"{_q(off)} within 5% of the high"
        else:
            points = Decimal("0")
            detail = _q(off)
        parts.append(_part("off_52w", points, detail))
        total += points
        present += 1

    move = _decimal(prior_rth)
    if move is None:
        missing.append("prior_rth")
    else:
        if move >= RUN_UP:
            points = Decimal("-0.75")
            flags.append("run_up_skip")
            detail = f"prior session {_q(move)} is at least +8%"
        else:
            points = Decimal("0")
            detail = _q(move)
        parts.append(_part("run_up", points, detail))
        total += points
        present += 1

    dollar = _decimal(dollar_volume)
    if dollar is None:
        missing.append("liquidity")
    else:
        if dollar < THIN_DOLLAR:
            points = Decimal("-0.5")
            flags.append("thin_liquidity")
            detail = f"median dollar volume {_q(dollar)} is under 20000000"
        else:
            points = Decimal("0")
            detail = _q(dollar)
        parts.append(_part("liquidity", points, detail))
        total += points
        present += 1

    ratio = _decimal(implied_ratio)
    if ratio is None:
        missing.append("implied_vs_realized")
    else:
        if ratio > IMPLIED_WIDE:
            points = Decimal("-0.25")
            flags.append("implied_understated")
            detail = f"median realized/implied {_q(ratio)} is above 1.5"
        elif ratio < IMPLIED_QUIET:
            points = Decimal("0.25")
            flags.append("implied_quiet")
            detail = f"median realized/implied {_q(ratio)} is under 0.5"
        else:
            points = Decimal("0")
            detail = _q(ratio)
        parts.append(_part("implied_vs_realized", points, detail))
        total += points
        present += 1

    regime = _decimal(market_return)
    if regime is None:
        missing.append("regime")
    else:
        if regime <= RISK_OFF:
            points = Decimal("-0.25")
            flags.append("risk_off")
            detail = f"20-session market return {_q(regime)} is -8% or worse"
        else:
            points = Decimal("0")
            detail = _q(regime)
        parts.append(_part("regime", points, detail))
        total += points
        present += 1

    base["breakdown"] = parts
    base["missing"] = missing
    base["flags"] = flags
    base["score"] = None if present == 0 else _q(total)
    return base


def shadow_for(*, symbol: str, report_date: date, beats, compared, off_52w, prior_rth,
               bars, market_bars, implied_rows) -> dict:
    """Score one calendar name from the bars and histories already on the sheet."""
    prior = prior_session(report_date)
    market = None if prior is None else trailing_return(market_bars, prior)
    return score_row(
        symbol=symbol,
        beats=beats,
        compared=compared,
        off_52w=off_52w,
        prior_rth=prior_rth,
        dollar_volume=median_dollar_volume(bars, report_date),
        implied_ratio=implied_realized_ratio(implied_rows),
        market_return=market,
    )
