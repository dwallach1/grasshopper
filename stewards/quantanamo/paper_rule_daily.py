#!/usr/bin/env python3
"""Daily paper-rule scores from stored quantanamo_paper_signals.

paper_return is the mean of completed round trips that session:
(sell paper_price / buy paper_price - 1). A buy with no later stored sell
does not get a mark-to-market return. cumulative_return compounds only the
sessions that have a return. holdout_flag stays null unless every signal
that day carries meta.holdout as true or false and they agree.

    python3 paper_rule_daily.py --dry-run
    python3 paper_rule_daily.py
"""
from __future__ import annotations

import argparse
import json
from decimal import Decimal, ROUND_HALF_UP

STEWARD = "quantanamo"
SIX = Decimal("0.000001")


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


def _text(number: Decimal | None) -> str:
    if number is None:
        return ""
    text = format(number.quantize(SIX, rounding=ROUND_HALF_UP), "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def _holdout(meta) -> bool | None:
    if not isinstance(meta, dict) or "holdout" not in meta:
        return None
    flag = meta.get("holdout")
    if flag is True:
        return True
    if flag is False:
        return False
    return None


def score_signals(rows: list[dict]) -> list[dict]:
    ordered = sorted(rows, key=lambda row: (str(row.get("session_date") or ""), str(row.get("rule_id") or ""), str(row.get("symbol") or "")))
    open_at: dict[tuple[str, str], Decimal] = {}
    buckets: dict[tuple[str, str], dict] = {}
    for row in ordered:
        rule = str(row.get("rule_id") or "")
        day = str(row.get("session_date") or "")
        symbol = str(row.get("symbol") or "")
        if not rule or len(day) != 10:
            continue
        bucket = buckets.setdefault((rule, day), {"n": 0, "returns": [], "flags": []})
        bucket["n"] += 1
        flag = _holdout(row.get("meta"))
        if flag is not None:
            bucket["flags"].append(flag)
        price = _num(row.get("paper_price"))
        action = row.get("action")
        key = (rule, symbol)
        if action == "buy" and price is not None and key not in open_at:
            open_at[key] = price
        elif action == "sell" and price is not None and key in open_at:
            entry = open_at.pop(key)
            bucket["returns"].append((price - entry) / entry)
    out = []
    running: dict[str, Decimal | None] = {}
    for rule, day in sorted(buckets):
        bucket = buckets[(rule, day)]
        day_return = None
        if bucket["returns"]:
            day_return = sum(bucket["returns"], Decimal("0")) / Decimal(len(bucket["returns"]))
            base = running.get(rule)
            running[rule] = day_return if base is None else (Decimal("1") + base) * (Decimal("1") + day_return) - Decimal("1")
        flags = bucket["flags"]
        holdout = flags[0] if flags and all(flag is flags[0] for flag in flags) and len(flags) == bucket["n"] else None
        out.append({
            "rule_id": rule,
            "session_date": day,
            "signals_n": str(bucket["n"]),
            "paper_return": _text(day_return),
            "cumulative_return": _text(running.get(rule)) if day_return is not None else _text(running.get(rule)),
            "holdout_flag": "" if holdout is None else ("true" if holdout else "false"),
        })
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Score paper rules from stored signals.")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--since", default="2020-01-01")
    args = parser.parse_args(argv)
    from steward_rpc import call
    payload = call(STEWARD, "steward_paper_signals", {"since": args.since})
    rows = payload.get("rows") if isinstance(payload, dict) else []
    scored = score_signals(rows if isinstance(rows, list) else [])
    if args.dry_run:
        print(json.dumps({"rows": len(scored)}))
        return 0
    result = call(STEWARD, "upsert_paper_rule_daily", {"rows": scored}) if scored else {"seen": 0, "written": 0}
    print(json.dumps(result, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
