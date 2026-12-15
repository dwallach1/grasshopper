#!/usr/bin/env python3
"""One book row per New York session that has an Agentic snapshot.

NAV and cash are that day's last snapshot. Deployed percent is
(nav - cash) / nav in percent points. Drawdown is versus the high of the
stored NAVs so far. A holiday or weekend snapshot is not a session.
Open risk is the sum of stored lot risks only when every lot open that
session has one. Otherwise it is null, not zero. A missing SPY close stays
null. Realized P/L is null when no close is stored or any close lacks a P/L.

    python3 stewards/quantanamo/book_state.py --dry-run
    python3 stewards/quantanamo/book_state.py
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

STEWARD = "quantanamo"
NY = ZoneInfo("America/New_York")
HOLIDAYS = {
    "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
    "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
    "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
    "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19", "2028-07-04",
    "2028-09-04", "2028-11-23", "2028-12-25",
}
SIX = Decimal("0.000001")


def _num(value) -> Decimal | None:
    if value is None or isinstance(value, bool) or value == "":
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


def _day(value) -> datetime | None:
    if not value:
        return None
    text = str(value)[:10]
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        return None


def is_session(day: str) -> bool:
    parsed = _day(day)
    if parsed is None or day in HOLIDAYS:
        return False
    return parsed.weekday() < 5


def _ny_day(value) -> str | None:
    if not value:
        return None
    text = str(value).replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return str(value)[:10] if len(str(value)) >= 10 else None
    if parsed.tzinfo is None:
        return parsed.date().isoformat()
    return parsed.astimezone(NY).date().isoformat()


def book_rows(payload: dict) -> list[dict]:
    snapshots = [row for row in payload.get("snapshots") or [] if is_session(str(row.get("session_date") or ""))]
    snapshots.sort(key=lambda row: str(row.get("session_date")))
    marks_by_day: dict[str, list] = {}
    for mark in payload.get("marks") or []:
        marks_by_day.setdefault(str(mark.get("session_date")), []).append(mark)
    spy = {str(row.get("session_date")): _num(row.get("close")) for row in payload.get("spy") or []}
    realized = _realized(payload.get("outcomes") or [])
    lots = payload.get("lots") or []
    rows = []
    high = None
    for snap in snapshots:
        day = str(snap.get("session_date"))
        nav = _num(snap.get("nav"))
        if nav is None or nav <= 0:
            continue
        cash = _num(snap.get("cash"))
        deployed = None if cash is None else (nav - cash) / nav * Decimal("100")
        high = nav if high is None or nav > high else high
        drawdown = None if high is None or high <= 0 else (high - nav) / high * Decimal("100")
        expected = _open_ids(lots, day)
        day_marks = marks_by_day.get(day) or []
        risk, open_lots = _risk(expected, day_marks)
        spy_close = spy.get(day)
        if spy_close is not None and spy_close <= 0:
            spy_close = None
        rows.append({
            "steward": "quantanamo",
            "session_date": day,
            "nav": _text(nav),
            "cash": _text(cash),
            "deployed_pct": _text(deployed),
            "open_risk": _text(risk),
            "hwm": _text(high),
            "drawdown_pct": _text(drawdown),
            "open_lots": open_lots,
            "realized_pnl_day": _text(realized.get(day)),
            "spy_close": _text(spy_close) if spy_close is not None else "",
            "unit": "USD",
            "source": "account_snapshots",
            "as_of": str(snap.get("observed_at") or ""),
        })
    return rows


def _open_ids(lots: list, day: str) -> set[str]:
    ids = set()
    for lot in lots:
        opened = _ny_day(lot.get("opened_at"))
        closed = _ny_day(lot.get("closed_at"))
        if opened and opened <= day and (closed is None or closed >= day):
            ids.add(str(lot.get("lot_id")))
    return ids


def _risk(expected: set[str], marks: list) -> tuple[Decimal | None, list | None]:
    if not marks:
        return None, None
    seen = {str(mark.get("lot_id")) for mark in marks}
    listed = []
    for mark in marks:
        listed.append({
            "id": str(mark.get("lot_id")),
            "symbol": mark.get("symbol"),
            "qty": _plain(mark.get("quantity")),
            "mark": _plain(mark.get("close")),
            "line": _plain(mark.get("line_price")),
            "stage": mark.get("ratchet_stage"),
        })
    if seen != expected:
        return None, listed
    total = Decimal("0")
    for mark in marks:
        risk = _num(mark.get("risk_to_stop"))
        if risk is None:
            return None, listed
        total += risk
    return total, listed


def _plain(value):
    number = _num(value)
    if number is None:
        return None
    return json.loads(_text(number))


def _realized(outcomes: list) -> dict[str, Decimal | None]:
    grouped: dict[str, list] = {}
    for row in outcomes:
        day = _ny_day(row.get("closed_at"))
        if not day:
            continue
        grouped.setdefault(day, []).append(_num(row.get("realized_pnl")) if row.get("realized_pnl") not in (None, "") else None)
    out = {}
    for day, values in grouped.items():
        if any(value is None for value in values):
            out[day] = None
        else:
            out[day] = sum(values, Decimal("0"))
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write book_daily_state from stored snapshots.")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    from steward_rpc import call
    payload = call(STEWARD, "steward_book_daily_inputs", {})
    if not isinstance(payload, dict):
        payload = {}
    rows = book_rows(payload)
    if args.dry_run:
        print(json.dumps({"rows": len(rows), "first": rows[0]["session_date"] if rows else None, "last": rows[-1]["session_date"] if rows else None}))
        return 0
    result = call(STEWARD, "upsert_book_daily_state", {"rows": rows}) if rows else {"seen": 0, "written": 0}
    print(json.dumps(result, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
