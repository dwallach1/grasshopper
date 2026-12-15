#!/usr/bin/env python3
"""Append a stored sentence, or backfill sentences from the ledger.

Live use, from a routine:

    python3 narrate.py --kind thought --text "ORCL report is tomorrow."
    python3 narrate.py --kind alert --text "MCO is near the line." --symbol MCO

Backfill writes one row per decision, lesson, and fill that already has
honest text. A missing price is left out of the sentence. A lesson summary
is copied, clipped to 280 characters, and not rewritten into new words.

    python3 narrate.py --backfill --dry-run
    python3 narrate.py --backfill
"""
from __future__ import annotations

import argparse
import json
import re
from decimal import Decimal

STEWARD = "quantanamo"
KINDS = (
    "thought", "decision", "lesson", "fill", "alert",
    "observation", "hypothesis", "mistake", "test_result", "blocker",
)
LIMIT = 280


def clip(text: str) -> str:
    collapsed = re.sub(r"\s+", " ", text).strip()
    return collapsed[:LIMIT]


def _num(value) -> Decimal | None:
    if value is None or isinstance(value, bool) or value == "":
        return None
    try:
        number = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except Exception:
        return None
    if not number.is_finite() or number <= 0:
        return None
    return number


def _price(number: Decimal) -> str:
    text = format(number, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def decision_text(row: dict) -> str | None:
    symbol = str(row.get("instrument") or "").strip().upper()
    decision = row.get("decision")
    if not symbol or decision not in ("enter", "skip"):
        return None
    head = f"Entered {symbol}" if decision == "enter" else f"Passed on {symbol}"
    price = _num(row.get("book_price"))
    if price is not None:
        head += f" at {_price(price)}"
    head += "."
    reason = str(row.get("reason") or "").strip()
    if reason:
        head = f"{head} {reason}"
    return clip(head)


def lesson_text(row: dict) -> str | None:
    summary = clip(str(row.get("summary") or ""))
    return summary or None


def fill_text(row: dict) -> str | None:
    side = row.get("side")
    symbol = str(row.get("symbol") or "").strip().upper()
    qty = _num(row.get("quantity"))
    price = _num(row.get("price"))
    if side not in ("buy", "sell") or not symbol or qty is None or price is None:
        return None
    verb = "Bought" if side == "buy" else "Sold"
    return clip(f"{verb} {_price(qty)} {symbol} at {_price(price)}.")


def backfill_rows(sources: dict) -> list[dict]:
    rows = []
    for decision in sources.get("decisions") or []:
        text = decision_text(decision)
        if not text:
            continue
        symbol = str(decision.get("instrument") or "").strip().upper()
        rows.append(_row(
            "decision", text, decision.get("decided_at"), symbol,
            "decision_candidates", str(decision.get("id")),
        ))
    for lesson in sources.get("lessons") or []:
        text = lesson_text(lesson)
        if not text:
            continue
        symbol = str(lesson.get("symbol") or "").strip().upper()
        rows.append(_row(
            "lesson", text, lesson.get("created_at"), symbol,
            "research_lessons", str(lesson.get("id")),
        ))
    for fill in sources.get("fills") or []:
        text = fill_text(fill)
        if not text:
            continue
        symbol = str(fill.get("symbol") or "").strip().upper()
        rows.append(_row(
            "fill", text, fill.get("executed_at"), symbol,
            "broker_fills", str(fill.get("id")),
        ))
    return rows


def _row(kind: str, text: str, ts, symbol: str, source_table: str, source_id: str) -> dict:
    related = [f"{source_table}:{source_id}"]
    return {
        "ts": ts,
        "steward": STEWARD,
        "kind": kind,
        "text": text,
        "symbol": symbol,
        "related_ids": related,
        "refs": {"table": source_table, "ids": [source_id], "symbols": [symbol] if symbol else []},
        "published": "true",
        "source_table": source_table,
        "source_id": source_id,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Append a QUANTANAMO narration row.")
    parser.add_argument("--kind", choices=KINDS)
    parser.add_argument("--text")
    parser.add_argument("--symbol", default="")
    parser.add_argument("--related", action="append", default=[])
    parser.add_argument("--ts")
    parser.add_argument("--backfill", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if args.backfill == bool(args.kind or args.text):
        parser.error("pass --kind and --text, or --backfill")
    if args.backfill:
        from steward_rpc import call
        sources = call(STEWARD, "steward_narration_sources", {"limit": 200})
        rows = backfill_rows(sources if isinstance(sources, dict) else {})
        if args.dry_run:
            print(json.dumps({"rows": len(rows), "sample": rows[0]["text"] if rows else None}))
            return 0
        result = call(STEWARD, "append_agent_narration", {"rows": rows}) if rows else {"seen": 0, "written": 0}
        print(json.dumps(result, default=str))
        return 0
    text = clip(args.text or "")
    if not text or len(re.sub(r"\s+", " ", args.text or "").strip()) > LIMIT:
        raise SystemExit("text must be 1 to 280 characters")
    symbol = args.symbol.strip().upper()
    row = {
        "steward": STEWARD,
        "kind": args.kind,
        "text": text,
        "symbol": symbol,
        "related_ids": args.related,
        "refs": {"ids": args.related, "symbols": [symbol] if symbol else []},
        "published": "true",
    }
    if args.ts:
        row["ts"] = args.ts
    if args.dry_run:
        print(json.dumps(row))
        return 0
    from steward_rpc import call
    print(json.dumps(call(STEWARD, "append_agent_narration", row), default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
