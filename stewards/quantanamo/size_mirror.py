#!/usr/bin/env python3
"""A mirror of the equity branch of steward_sizing_guidance, for tests.

The live size is the SQL function. This copy exists so the edge cases can be
checked without a database. It is not wired to an order. Cash is
min(cash, buying_power) when both are passed: buying power above cash does
not increase the size. PLTR is refused.
"""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

SIX = Decimal("0.000001")
ONE = Decimal("1")
STALE_MINUTES = 360


def _decimal(value, *, allow_zero: bool = False) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except Exception:
        return None
    if not number.is_finite():
        return None
    if number < 0 or (number == 0 and not allow_zero):
        return None
    return number


def _q(number: Decimal) -> Decimal:
    return number.quantize(SIX, rounding=ROUND_HALF_UP)


def spendable_cash(cash, buying_power=None) -> Decimal:
    """No margin: the size cannot use buying power that exceeds cash."""
    held = _decimal(cash, allow_zero=True) or Decimal("0")
    if held < 0:
        held = Decimal("0")
    if buying_power is None:
        return held
    power = _decimal(buying_power, allow_zero=True)
    if power is None or power < 0:
        power = Decimal("0")
    return min(held, power)


def size_equity(*, requested=None, max_stake=None, cash=None, buying_power=None, headroom=None,
                entry=None, invalidation=None, expected_move=None, book_age_minutes=None,
                thesis_status=None, gate_score=None, results_confidence=None,
                thesis_id="earnings_gap_structure", paper_only: bool = False,
                symbol: str | None = None, unit: str = "USD") -> dict:
    """Equity sizing gates, in the same order as steward_sizing_guidance."""
    symbol_text = str(symbol or "").upper()
    if symbol_text == "PLTR":
        return _blocked("compliance_block", requested, "PLTR is not a candidate.")
    cash_px = spendable_cash(cash, buying_power)
    stake = _decimal(max_stake, allow_zero=True) or Decimal("0")
    room = _decimal(headroom, allow_zero=True)
    if room is None:
        room = Decimal("0")
    entry_px = _decimal(entry)
    line_px = _decimal(invalidation)
    move = _decimal(expected_move)
    no_inval = line_px is None
    if entry_px is not None and line_px is not None and line_px < entry_px:
        line_frac = (entry_px - line_px) / entry_px
        line_govern = True
    else:
        line_frac = ONE
        line_govern = False
    if move is not None and move > line_frac:
        govern = "expected_move"
        risk_frac = move
    elif line_govern:
        govern = "line"
        risk_frac = line_frac
    else:
        govern = None
        risk_frac = line_frac if move is None else max(line_frac, move)
    if requested is not None:
        asked = _decimal(requested)
        if asked is None or asked <= 0:
            raise ValueError("requested size must be positive")
    else:
        asked = None
    base = min(asked or Decimal("0"), stake, cash_px)
    old = min(base, max(room, Decimal("0")) / line_frac)
    if asked is None:
        sized = None
    elif govern == "expected_move":
        sized = old * line_frac / move
    else:
        sized = old

    status = str(thesis_status or "")
    unknown = thesis_id is None or thesis_id == ""
    rejected = status == "rejected"
    killed = status in {"killed", "retired"}
    paper = bool(paper_only)
    score = gate_score if isinstance(gate_score, int) else None
    gate = status == "hardening" and score is not None and score >= 80
    stale = book_age_minutes is None or int(book_age_minutes) > STALE_MINUTES
    exposure = room <= 0
    if unknown:
        reason = "unknown_thesis"
    elif rejected:
        reason = "thesis_rejected"
    elif killed:
        reason = "thesis_killed"
    elif paper:
        reason = "paper_only"
    elif thesis_id is None:
        reason = "quantanamo_requires_thesis"
    elif results_confidence is None and status == "hardening":
        reason = "quantanamo_unscored"
    elif not gate:
        reason = "quantanamo_confidence_gate"
    elif no_inval:
        reason = "missing_invalidation"
    elif stale:
        reason = "stale_book"
    elif exposure:
        reason = "exposure_cap"
    else:
        reason = None
    note = None
    allowed = reason is None
    if allowed and govern == "expected_move" and sized is not None and _q(old) >= 1 and _q(sized) < 1 and unit == "USD":
        allowed = False
        reason = "below_minimum"
        note = "The earnings move leaves less than $1. That is below the minimum, so the size is zero."
        sized = Decimal("0")
    elif allowed and govern == "expected_move" and sized is not None and move is not None:
        note = f"Sized for a {(move * 100):.1f}% earnings move, not the {(line_frac * 100):.1f}% line."
    if not allowed:
        sized_out = Decimal("0") if asked is not None else None
    else:
        sized_out = None if sized is None else _q(sized)
    return {
        "entry_allowed": allowed,
        "entry_blocked_reason": reason,
        "sized_notional": sized_out,
        "risk_distance": govern,
        "risk_fraction": _q(risk_frac),
        "spendable_cash": _q(cash_px),
        "size_note": note,
        "live": False,
        "mirror_of": "steward_sizing_guidance",
    }


def _blocked(reason: str, requested, note: str) -> dict:
    asked = requested is not None
    return {
        "entry_allowed": False,
        "entry_blocked_reason": reason,
        "sized_notional": Decimal("0") if asked else None,
        "risk_distance": None,
        "risk_fraction": None,
        "spendable_cash": None,
        "size_note": note,
        "live": False,
        "mirror_of": "steward_sizing_guidance",
    }
