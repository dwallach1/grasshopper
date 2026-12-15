#!/usr/bin/env python3
"""Paper signals for a phase-4 spec that cleared the go-live gate.

The lock session is 2026-12-21. A day before that is refused. PLTR is refused.
If no spec survived, the command records nothing. This does not place an order
and does not change a live default.
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
SURVIVORS = HERE / "research" / "phase4_survivors.json"
LOCK = date(2026, 12, 21)


def load_survivors(path: Path = SURVIVORS) -> list[dict]:
    if not path.exists():
        return []
    doc = json.loads(path.read_text())
    return list(doc.get("survivors") or [])


def record(day: date, events: list[dict], survivors: list[dict]) -> dict:
    if day < LOCK:
        raise RuntimeError(f"{day.isoformat()} is before the phase-4 lock session {LOCK.isoformat()}")
    for event in events:
        if str(event.get("symbol") or "").upper() == "PLTR":
            raise RuntimeError("PLTR is not a paper signal")
        for bar in event.get("path") or []:
            if isinstance(bar, dict) and str(bar.get("day") or "") > day.isoformat():
                raise RuntimeError("event path has a bar after the record day")
    if not survivors:
        return {"day": day.isoformat(), "survivors": [], "rows": [], "paper_only": True}
    rows = []
    for rule in survivors:
        matched = [
            event for event in events
            if str(event.get("symbol") or "").upper() not in {"", "PLTR", "FLAT"}
            and event.get("rule_id") == rule["id"]
            and event.get("session_date") == day.isoformat()
        ]
        if not matched:
            rows.append({
                "session_date": day.isoformat(),
                "rule_id": rule["id"],
                "symbol": "FLAT",
                "action": "flat",
                "paper_price": None,
                "note": "no name passed the rule",
            })
            continue
        for event in matched:
            price = event.get("paper_price")
            rows.append({
                "session_date": day.isoformat(),
                "rule_id": rule["id"],
                "symbol": str(event["symbol"]).upper(),
                "action": event.get("action") or "buy",
                "paper_price": price if isinstance(price, (int, float)) and price > 0 else None,
                "note": "paper only",
            })
    return {"day": day.isoformat(), "survivors": [row["id"] for row in survivors], "rows": rows, "paper_only": True}


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])
    if not command or command[0] not in {"record", "report"}:
        print(json.dumps({"error": "use record --day YYYY-MM-DD or report"}))
        return 1
    survivors = load_survivors()
    if command[0] == "report":
        print(json.dumps({"survivors": survivors, "forward_start": LOCK.isoformat(), "paper_only": True}, indent=2))
        return 0
    if "--day" not in command:
        print(json.dumps({"error": "record needs --day"}))
        return 1
    day = date.fromisoformat(command[command.index("--day") + 1])
    events = []
    if "--events" in command:
        payload = json.loads(Path(command[command.index("--events") + 1]).read_text())
        events = payload if isinstance(payload, list) else payload.get("events") or []
    print(json.dumps(record(day, events, survivors), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
