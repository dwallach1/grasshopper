#!/usr/bin/env python3
"""Official daily marks and the ratchet log for QUANTANAMO lots.

Yahoo's daily chart is the only price source. A null close is a missing
session and is not written. Nothing is interpolated. Size and P/L come from
ledger fills. When the fills are not there, those fields stay null.

The ratchet stage on a session is the stage in force that day, before that
close raises the line. none / cost / trail / half_sold match 0 / 1 / 2 / 3.
The line starts at the lot's stored invalidation when that line is below the
entry. It is never invented at 7%.

    python3 stewards/quantanamo/lot_marks.py --dry-run
    python3 stewards/quantanamo/lot_marks.py

Run on the box from /workspace/quantanamo after sync_box.sh.
"""
from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

STEWARD = "quantanamo"
SOURCE = "yahoo_chart"
NY = ZoneInfo("America/New_York")
EARLY_CLOSE = {
    "2026-11-27", "2026-12-24",
    "2027-11-26",
    "2028-07-03", "2028-11-24",
}
COST_AT = Decimal("0.08")
TRAIL_AT = Decimal("0.12")
TRAIL_OF_HIGH = Decimal("0.93")
HALF_AT = Decimal("0.20")
SIX = Decimal("0.000001")


def session_date(stamp: int) -> str:
    return datetime.fromtimestamp(int(stamp), tz=NY).date().isoformat()


def _num(value) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except Exception:
        return None
    if not number.is_finite():
        return None
    return number


def _text(number: Decimal | None) -> str:
    if number is None:
        return ""
    text = format(number.quantize(SIX, rounding=ROUND_HALF_UP), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def _pct(number: Decimal) -> str:
    return _text(number * Decimal("100"))


def bars_from_chart(payload: dict) -> list[dict]:
    """Official daily bars. A null or non-positive close is skipped, not filled."""
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not isinstance(result, dict):
        return []
    stamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    if not isinstance(quote, dict):
        return []
    closes = quote.get("close") if isinstance(quote.get("close"), list) else []
    opens = quote.get("open") if isinstance(quote.get("open"), list) else []
    highs = quote.get("high") if isinstance(quote.get("high"), list) else []
    lows = quote.get("low") if isinstance(quote.get("low"), list) else []
    rows = []
    seen = set()
    for index, stamp in enumerate(stamps):
        if index >= len(closes) or closes[index] is None:
            continue
        try:
            close = float(closes[index])
            day = session_date(int(stamp))
        except (TypeError, ValueError, OSError):
            continue
        if not close > 0 or day in seen:
            continue
        seen.add(day)
        rows.append({
            "session_date": day,
            "open": _field(opens, index, close),
            "high": _field(highs, index, close),
            "low": _field(lows, index, close),
            "close": _text(Decimal(str(close))),
        })
    rows.sort(key=lambda row: row["session_date"])
    return rows


def _field(values: list, index: int, close: float) -> str:
    if index >= len(values) or values[index] is None:
        return ""
    try:
        price = Decimal(str(float(values[index])))
    except (TypeError, ValueError):
        return ""
    if price <= 0:
        return ""
    close_d = Decimal(str(close))
    return _text(price) if price > 0 else ""


def _consistent(bar: dict) -> dict:
    """Drop an open, high, or low that disagrees with the official close."""
    close = _num(bar.get("close"))
    high = _num(bar.get("high")) or None
    low = _num(bar.get("low")) or None
    open_ = _num(bar.get("open")) or None
    if high is not None and close is not None and high < close:
        high = None
    if low is not None and close is not None and low > close:
        low = None
    if high is not None and low is not None and high < low:
        high = None
        low = None
    if open_ is not None and open_ <= 0:
        open_ = None
    return {
        "session_date": bar["session_date"],
        "open": open_,
        "high": high,
        "low": low,
        "close": close,
    }


def session_close_at(day_text: str) -> datetime:
    hour = 13 if day_text in EARLY_CLOSE else 16
    year, month, day = (int(part) for part in day_text.split("-"))
    return datetime(year, month, day, hour, 0, tzinfo=NY)


def _when(value) -> datetime | None:
    if not value:
        return None
    text = str(value).replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _held(fills: list, as_of: datetime) -> tuple[Decimal, Decimal] | None:
    qty = Decimal("0")
    basis = Decimal("0")
    ordered = sorted(fills, key=lambda row: str(row.get("executed_at") or ""))
    for fill in ordered:
        at = _when(fill.get("executed_at"))
        if at is None or at > as_of:
            continue
        side = str(fill.get("side") or "")
        q = _num(fill.get("quantity"))
        px = _num(fill.get("price"))
        if q is None or px is None or q <= 0 or px <= 0:
            continue
        if side == "buy":
            basis += q * px
            qty += q
        elif side == "sell" and qty > 0:
            sell = min(qty, q)
            basis -= (basis / qty) * sell
            qty -= sell
    if qty <= 0:
        return None
    return qty, basis / qty


def _entry(lot: dict, fills: list) -> Decimal | None:
    for fill in sorted(fills, key=lambda row: str(row.get("executed_at") or "")):
        if str(fill.get("side") or "") != "buy":
            continue
        px = _num(fill.get("price"))
        if px is not None and px > 0:
            return px
    cost = _num(lot.get("average_cost"))
    if cost is not None and cost > 0:
        return cost
    return None


def _starting_line(lot: dict, entry: Decimal | None) -> tuple[Decimal | None, str | None]:
    line = _num(lot.get("invalidation_price"))
    if line is None or line <= 0:
        return None, None
    if entry is None:
        return line, "structural"
    if line < entry:
        return line, "structural"
    return None, None


def earnings_hold(lot: dict) -> bool | None:
    """True only when a stored report date is still unreported."""
    report = lot.get("earnings_report_date")
    if report in (None, ""):
        return None
    reported = lot.get("earnings_reported")
    if reported is True:
        return False
    if reported is False:
        return True
    return None


def _covers(lot: dict, day: str) -> bool:
    opened = _when(lot.get("opened_at"))
    if opened is None:
        return False
    close_at = session_close_at(day)
    if opened > close_at:
        return False
    closed = _when(lot.get("closed_at"))
    if closed is not None and closed < close_at:
        return False
    return True


def marks_for_lot(lot: dict, bars: list[dict]) -> tuple[list[dict], list[dict], dict | None]:
    """Return daily rows, change-log rows, and the current risk state."""
    fills = lot.get("fills") if isinstance(lot.get("fills"), list) else []
    entry = _entry(lot, fills)
    line, reason = _starting_line(lot, entry)
    stage = "none"
    high_water = entry
    previous: Decimal | None = None
    daily = []
    for raw in bars:
        bar = _consistent(raw)
        close = bar["close"]
        if close is None or close <= 0:
            continue
        day = str(raw.get("session_date") or "")
        if len(day) != 10:
            previous = close
            continue
        in_lot = _covers(lot, day)
        day_change = None if previous is None or previous <= 0 else (close - previous) / previous
        if in_lot:
            held = _held(fills, session_close_at(day)) if fills else None
            qty = held[0] if held else None
            avg = held[1] if held else None
            distance = None if line is None or line <= 0 else (close - line) / close
            unrealized = None if qty is None or avg is None else (close - avg) * qty
            risk = None if qty is None or line is None else max(close - line, Decimal("0")) * qty
            daily.append({
                "lot_id": str(lot.get("lot_id") or ""),
                "symbol": str(lot.get("symbol") or "").upper(),
                "session_date": day,
                "open": _text(bar["open"]),
                "high": _text(bar["high"]),
                "low": _text(bar["low"]),
                "close": _text(close),
                "prev_close": _text(previous) if previous is not None else "",
                "day_change_pct": "" if day_change is None else _pct(day_change),
                "distance_to_stop_pct": "" if distance is None else _pct(distance),
                "unrealized_pnl": "" if unrealized is None else _text(unrealized),
                "risk_to_stop": "" if risk is None else _text(risk),
                "quantity": "" if qty is None else _text(qty),
                "ratchet_stage": stage,
                "line_price": _text(line) if line is not None else "",
            })
            peak = bar["high"] if bar["high"] is not None else close
            if entry is not None and entry > 0:
                if high_water is None or peak > high_water:
                    high_water = peak
                gain = (high_water - entry) / entry
                if gain >= HALF_AT:
                    stage = "half_sold"
                elif gain >= TRAIL_AT and stage != "half_sold":
                    stage = "trail"
                elif gain >= COST_AT and stage == "none":
                    stage = "cost"
                if stage != "none":
                    floor = entry
                    if stage in ("trail", "half_sold"):
                        floor = max(floor, high_water * TRAIL_OF_HIGH)
                    line = floor if line is None else max(line, floor)
                    reason = "trail" if stage in ("trail", "half_sold") else "cost"
        previous = close
    log = _changes(daily)
    state = None
    if daily:
        last = daily[-1]
        qty = _num(last["quantity"]) if last["quantity"] else None
        last_close = _num(last["close"])
        current_risk = None
        if qty is not None and line is not None and last_close is not None:
            current_risk = max(last_close - line, Decimal("0")) * qty
        state = {
            "lot_id": last["lot_id"],
            "symbol": last["symbol"],
            "ratchet_stage": stage,
            "line_price": _text(line) if line is not None else "",
            "line_reason": reason or "",
            "high_water_price": _text(high_water) if high_water is not None else "",
            "risk_to_stop_usd": "" if current_risk is None else _text(current_risk),
            "is_earnings_hold": {True: "true", False: "false"}.get(earnings_hold(lot), ""),
        }
    return daily, log, state


def _changes(daily: list[dict]) -> list[dict]:
    log = []
    previous = None
    for row in daily:
        key = (row["ratchet_stage"], row["line_price"])
        if previous == key:
            continue
        previous = key
        log.append({
            "lot_id": row["lot_id"],
            "symbol": row["symbol"],
            "session_date": row["session_date"],
            "ratchet_stage": row["ratchet_stage"],
            "line_price": row["line_price"],
            "line_reason": _reason(row["ratchet_stage"], row["line_price"]),
            "high_water_price": "",
        })
    return log


def _reason(stage: str, line_price: str) -> str:
    if not line_price:
        return ""
    if stage in ("trail", "half_sold"):
        return "trail"
    if stage == "cost":
        return "cost"
    return "structural"


def fetch_chart(symbol: str, start: datetime) -> dict:
    end = datetime.now(timezone.utc) + timedelta(days=2)
    quoted = urllib.parse.quote(symbol, safe="")
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{quoted}"
        f"?period1={int(start.timestamp())}&period2={int(end.timestamp())}&interval=1d&events=div%7Csplit"
    )
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "grasshopper-quantanamo/lot-marks", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read()
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"yahoo chart HTTP {exc.code}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise RuntimeError(f"yahoo chart {type(exc).__name__}") from None
    try:
        return json.loads(body.decode() or "{}")
    except ValueError as exc:
        raise RuntimeError("yahoo chart response is not JSON") from exc


def _chunks(rows: list, size: int = 300):
    for index in range(0, len(rows), size):
        yield rows[index:index + size]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write official lot marks and the ratchet log.")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    from steward_rpc import call
    lots = call(STEWARD, "steward_lot_mark_inputs", {})
    if not isinstance(lots, list):
        lots = []
    by_symbol: dict[str, list] = {}
    for lot in lots:
        symbol = str(lot.get("symbol") or "").upper()
        if symbol:
            by_symbol.setdefault(symbol, []).append(lot)
    daily_rows = []
    states = []
    logs = []
    skipped = []
    for symbol, group in sorted(by_symbol.items()):
        opened = [_when(lot.get("opened_at")) for lot in group]
        opened = [item for item in opened if item is not None]
        if not opened:
            continue
        start = min(opened) - timedelta(days=10)
        try:
            bars = bars_from_chart(fetch_chart(symbol, start))
        except RuntimeError as exc:
            skipped.append({"symbol": symbol, "error": str(exc)})
            continue
        for lot in group:
            marks, log, state = marks_for_lot(lot, bars)
            daily_rows.extend(marks)
            logs.extend(log)
            if state is not None:
                states.append(state)
    summary = {
        "lots": len(lots) if isinstance(lots, list) else 0,
        "marks": len(daily_rows),
        "states": len(states),
        "log": len(logs),
        "skipped_symbols": skipped,
    }
    if args.dry_run:
        print(json.dumps(summary))
        return 0
    written = {"marks": [], "risk": []}
    for chunk in _chunks(daily_rows):
        written["marks"].append(call(STEWARD, "upsert_lot_daily_marks", {"rows": chunk}))
    grouped: dict[str, list] = {}
    for row in logs:
        grouped.setdefault(row["lot_id"], []).append(row)
    for state in states:
        written["risk"].append(call(
            STEWARD, "upsert_lot_risk_state",
            {"state": state, "log": grouped.get(state["lot_id"], [])},
        ))
    print(json.dumps({"summary": summary, "written": written}, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
