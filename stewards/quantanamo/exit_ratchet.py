#!/usr/bin/env python3
"""Shadow profit ratchet for an equity lot. The live exit is unchanged.

line_watch still exits the whole lot when a regular-session print touches the
lot's own line. This module replays a different path on daily bars so it can
be compared later. It does not place an order and it does not write a line.

The replay assumption, labeled as such: the structural line is 7% under the
entry close, the midpoint of the 6-8% band, unless the caller passes the
lot's line. Fills are rule levels when the bar traded through them, the open
when the open is already through the line, and the close on a time stop.
A bar the provider marked filled-in is skipped. Premarket and after-hours
bars are skipped.

On each later regular session, judged in that order:

1. The line in force is the line from prior sessions. This bar's high does
   not raise the line that this bar can hit.
2. An open at or below the line exits the remainder at the open.
3. A low at or below the line exits the remainder at the line, including a
   low that closes back above the line.
4. If the running high is at least +8% over entry, the next session's line
   is at least the entry (cost). It never moves down.
5. If the running high is at least +12%, the next session's line is at least
   93% of that high.
6. If the running high is at least +20% and step 2-3 did not fire, half the
   remaining shares sell at entry * 1.20. The rest stay on the trail.
7. Otherwise the remainder sells at the close of the hold window (15
   sessions). A path that runs out of bars first is incomplete and is left
   out of a mean.
"""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

LINE_FRACTION = Decimal("0.07")
COST_AT = Decimal("0.08")
TRAIL_AT = Decimal("0.12")
TRAIL_OF_HIGH = Decimal("0.93")
HALF_AT = Decimal("0.20")
HOLD_SESSIONS = 15
SIX = Decimal("0.000001")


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


def structural_line(entry: Decimal, fraction: Decimal = LINE_FRACTION) -> Decimal:
    """7% under entry unless the caller names another fraction inside the band."""
    if fraction <= 0 or fraction >= 1:
        raise ValueError("line fraction must be between 0 and 1")
    return entry * (Decimal("1") - fraction)


def _usable(bar: dict) -> dict | None:
    if not isinstance(bar, dict):
        return None
    flag = bar.get("interpolated")
    if flag is True or str(flag or "").lower() == "true":
        return None
    session = str(bar.get("session") or "rth").lower()
    if session in {"pre", "post", "closed"}:
        return None
    open_ = _decimal(bar.get("open") if bar.get("open") is not None else bar.get("open_price"))
    high = _decimal(bar.get("high") if bar.get("high") is not None else bar.get("high_price"))
    low = _decimal(bar.get("low") if bar.get("low") is not None else bar.get("low_price"))
    close = _decimal(bar.get("close") if bar.get("close") is not None else bar.get("close_price"))
    if None in (open_, high, low, close) or min(open_, high, low, close) <= 0:
        return None
    day = str(bar.get("day") or bar.get("date") or bar.get("begins_at") or "")[:10]
    return {"day": day, "open": open_, "high": high, "low": low, "close": close}


def _fill(quantity: Decimal, price: Decimal, reason: str, day: str) -> dict:
    return {
        "quantity": _q(quantity),
        "price": _q(price),
        "reason": reason,
        "day": day,
    }


def replay(*, entry, bars, quantity=Decimal("1"), line=None, hold_sessions: int = HOLD_SESSIONS,
           ratchet: bool = False) -> dict:
    """Walk sessions after the entry close. `ratchet` False is the structural line only."""
    entry_px = _decimal(entry)
    qty = _decimal(quantity)
    if entry_px is None or entry_px <= 0 or qty is None or qty <= 0:
        raise ValueError("entry and quantity must be positive")
    level = _decimal(line) if line is not None else structural_line(entry_px)
    if level is None or level <= 0 or level >= entry_px:
        raise ValueError("the line must be below the entry")
    if hold_sessions < 1:
        raise ValueError("hold_sessions must be at least 1")
    remaining = qty
    high_water = entry_px
    half_sold = False
    fills = []
    seen = 0
    last_close = None
    last_day = ""
    complete = False
    reason = None
    for raw in bars or []:
        bar = _usable(raw)
        if bar is None:
            continue
        seen += 1
        last_close = bar["close"]
        last_day = bar["day"]
        if bar["open"] <= level:
            fills.append(_fill(remaining, bar["open"], "gap_line", bar["day"]))
            remaining = Decimal("0")
            complete = True
            reason = "gap_line"
            break
        if bar["low"] <= level:
            fills.append(_fill(remaining, level, "line", bar["day"]))
            remaining = Decimal("0")
            complete = True
            reason = "line"
            break
        if bar["high"] > high_water:
            high_water = bar["high"]
        if ratchet:
            gain = (high_water - entry_px) / entry_px
            if gain >= COST_AT:
                level = max(level, entry_px)
            if gain >= TRAIL_AT:
                level = max(level, high_water * TRAIL_OF_HIGH)
            if gain >= HALF_AT and not half_sold:
                half = remaining / 2
                fills.append(_fill(half, entry_px * (Decimal("1") + HALF_AT), "half_at_20", bar["day"]))
                remaining -= half
                half_sold = True
        if seen >= hold_sessions:
            fills.append(_fill(remaining, bar["close"], "time_stop", bar["day"]))
            remaining = Decimal("0")
            complete = True
            reason = "time_stop"
            break
    if remaining > 0:
        if last_close is None:
            reason = "no_bars"
        else:
            fills.append(_fill(remaining, last_close, "data_end", last_day))
            reason = "data_end"
        complete = False
    entry_notional = entry_px * qty
    exit_notional = Decimal("0")
    for fill in fills:
        exit_notional += Decimal(fill["quantity"]) * Decimal(fill["price"])
    ret = (exit_notional - entry_notional) / entry_notional
    return {
        "mode": "shadow" if ratchet else "structural",
        "live": not ratchet,
        "rule": "shadow-ratchet-v1" if ratchet else "structural-line-7pct",
        "entry": _q(entry_px),
        "quantity": _q(qty),
        "fills": fills,
        "return": _q(ret),
        "complete": complete,
        "reason": reason,
        "sessions": seen,
    }


def replay_structural(*, entry, bars, quantity=Decimal("1"), line=None,
                      hold_sessions: int = HOLD_SESSIONS) -> dict:
    return replay(entry=entry, bars=bars, quantity=quantity, line=line,
                  hold_sessions=hold_sessions, ratchet=False)


def replay_ratchet(*, entry, bars, quantity=Decimal("1"), line=None,
                   hold_sessions: int = HOLD_SESSIONS) -> dict:
    return replay(entry=entry, bars=bars, quantity=quantity, line=line,
                  hold_sessions=hold_sessions, ratchet=True)
