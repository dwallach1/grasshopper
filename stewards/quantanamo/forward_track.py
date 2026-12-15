#!/usr/bin/env python3
"""Paper signals for the three phase-3 rules locked on the train window.

  python3 stewards/quantanamo/forward_track.py record --day 2026-12-16
  python3 stewards/quantanamo/forward_track.py record --day 2026-12-16 --events day.json
  python3 stewards/quantanamo/forward_track.py record --day 2026-12-16 --events day.json --execute
  python3 stewards/quantanamo/forward_track.py report

A day before the lock session is refused. PLTR is refused. A bar after the
record day is refused. A missing close is stored as null. --execute calls the
ledger. Without it, the local journal and the printed SQL are the record.
This does not place an order and does not change a live default.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESEARCH = HERE / "research"
NOMINEES = RESEARCH / "phase3_nominees.json"
JOURNAL = RESEARCH / "forward_journal.jsonl"
LINE = 0.07
HOLD = 10
DRIFT = frozenset({"eps_trend_drift", "rev_trend_drift"})


def load_nominees(path: Path = NOMINEES) -> dict:
    doc = json.loads(path.read_text())
    if doc.get("holdout_used"):
        raise RuntimeError("nominees were locked with the holdout")
    if len(doc.get("rules") or []) > 3:
        raise RuntimeError("the paper book follows three rules")
    return doc


def _day(value: str) -> date:
    return date.fromisoformat(value)


def _price(value) -> float | None:
    if value is None or value == "":
        return None
    number = float(value)
    if number <= 0:
        return None
    return number


def _entry_day(event: dict, rule: dict) -> str | None:
    if rule.get("entry") == "reaction_close":
        return event.get("reaction_day")
    return event.get("pre_day")


def _entry_price(event: dict, rule: dict) -> float | None:
    key = "reaction_close" if rule.get("entry") == "reaction_close" else "pre_close"
    return _price(event.get(key))


def assert_no_future(event: dict, day: date) -> None:
    for bar in event.get("path") or []:
        if isinstance(bar, dict) and str(bar.get("day") or "") > day.isoformat():
            raise RuntimeError("event path has a bar after the record day")


def accept(event: dict, rule_id: str) -> bool:
    if rule_id == "eps_trend_drift":
        return event.get("_eps_q") is not None and float(event["_eps_q"]) >= 0.8
    if rule_id == "rev_trend_drift":
        return event.get("_rev_q") is not None and float(event["_rev_q"]) >= 0.8
    if rule_id == "sector_rs_pos":
        return event.get("sector_rs") is not None and float(event["sector_rs"]) > 0
    return False


def legs(event: dict) -> tuple[dict, list[dict]] | None:
    path = event.get("path") or []
    if not path or not isinstance(path[0], dict) or path[0].get("day") != event.get("pre_day"):
        return None
    reaction = None
    later = []
    for bar in path[1:]:
        if bar is None:
            if reaction is None:
                return None
            break
        if reaction is None:
            if bar.get("day") != event.get("reaction_day"):
                return None
            if any(bar.get(key) is None for key in ("open", "high", "low", "close")):
                return None
            reaction = bar
        else:
            if any(bar.get(key) is None for key in ("open", "high", "low", "close")):
                break
            later.append(bar)
    if reaction is None:
        return None
    return reaction, later


def paper_exit(event: dict, rule_id: str) -> tuple[float, str, str, str] | None:
    """Fill price, reason, day, and price source. None when the path does not exit yet."""
    got = legs(event)
    if got is None:
        return None
    reaction, later = got
    if rule_id in DRIFT:
        entry = _price(reaction.get("close"))
        bars = later
    else:
        entry = _price(event.get("pre_close"))
        bars = [reaction, *later]
    if entry is None:
        return None
    line = entry * (1 - LINE)
    for i, bar in enumerate(bars[:HOLD]):
        if float(bar["open"]) <= line:
            return float(bar["open"]), "gap", bar["day"], "bar_open"
        if float(bar["low"]) <= line:
            return line, "line", bar["day"], "rule_line"
        if i + 1 == HOLD:
            close = _price(bar.get("close"))
            if close is None:
                return None
            return close, "time", bar["day"], "bar_close"
    return None


def decide(day: date, events: list[dict], nominees: dict, journal: list[dict]) -> list[dict]:
    lock = _day(nominees["lock_session"])
    if day < lock:
        raise RuntimeError(f"{day.isoformat()} is before the lock session {lock.isoformat()}")
    rules = nominees["rules"]
    rows = []
    by_rule: dict[str, list] = {rule["id"]: [] for rule in rules}
    for event in events:
        symbol = str(event.get("symbol") or "").upper()
        if symbol == "PLTR":
            raise RuntimeError("PLTR is not a paper signal")
        assert_no_future(event, day)
        if not symbol or symbol == "FLAT":
            continue
        event = dict(event)
        event["symbol"] = symbol
        for rule in rules:
            if _entry_day(event, rule) == day.isoformat() and accept(event, rule["id"]):
                by_rule[rule["id"]].append(event)
    open_buys = _open_buys(journal)
    for rule in rules:
        matched = by_rule[rule["id"]]
        if not matched:
            rows.append(_row(day, rule["id"], "FLAT", "flat", None, None, "no name passed the rule"))
        for event in matched:
            price = _entry_price(event, rule)
            rows.append(_row(
                day, rule["id"], event["symbol"], "buy", price,
                None if price is None else "event_close",
                "paper buy",
                accepted=event.get("accepted"),
            ))
        for prior in open_buys.get(rule["id"], []):
            event = _find(events, prior)
            if event is None:
                continue
            assert_no_future(event, day)
            got = paper_exit(event, rule["id"])
            if got is None or got[2] != day.isoformat():
                continue
            price, why, _exit_day, source = got
            rows.append(_row(
                day, rule["id"], str(event["symbol"]).upper(), "sell",
                price if price > 0 else None,
                source if price > 0 else None,
                why,
                accepted=event.get("accepted"),
            ))
    return rows


def _find(events: list[dict], prior: dict) -> dict | None:
    wanted = prior.get("accepted") or (prior.get("meta") or {}).get("accepted")
    for event in events:
        if str(event.get("symbol") or "").upper() == prior.get("symbol") and event.get("accepted") == wanted:
            return event
    return None


def _open_buys(journal: list[dict]) -> dict[str, list[dict]]:
    sold = set()
    for row in journal:
        if row.get("action") == "sell":
            sold.add((row["rule_id"], row["symbol"], row.get("accepted") or (row.get("meta") or {}).get("accepted")))
    out: dict[str, list] = {}
    for row in journal:
        if row.get("action") != "buy":
            continue
        key = (row["rule_id"], row["symbol"], row.get("accepted") or (row.get("meta") or {}).get("accepted"))
        if key in sold:
            continue
        out.setdefault(row["rule_id"], []).append(row)
    return out


def _row(day: date, rule_id: str, symbol: str, action: str, price, source, note: str, accepted=None) -> dict:
    meta = {"writer": "forward_track.py", "paper": True}
    if accepted:
        meta["accepted"] = accepted
    return {
        "session_date": day.isoformat(),
        "rule_id": rule_id,
        "symbol": symbol,
        "action": action,
        "paper_price": price,
        "price_source": source,
        "note": note,
        "accepted": accepted,
        "meta": meta,
    }


def read_journal(path: Path) -> list[dict]:
    if not path.exists():
        return []
    rows = []
    for line in path.read_text().splitlines():
        if line.strip():
            rows.append(json.loads(line))
    return rows


def append_journal(path: Path, rows: list[dict]) -> list[dict]:
    existing = {
        (row["session_date"], row["rule_id"], row["symbol"], row["action"])
        for row in read_journal(path)
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    fresh = []
    with path.open("a") as handle:
        for row in rows:
            key = (row["session_date"], row["rule_id"], row["symbol"], row["action"])
            if key in existing:
                continue
            handle.write(json.dumps(row) + "\n")
            existing.add(key)
            fresh.append(row)
    return fresh


def sql_for(row: dict) -> str:
    body = json.dumps({
        "session_date": row["session_date"],
        "rule_id": row["rule_id"],
        "symbol": row["symbol"],
        "action": row["action"],
        "paper_price": row["paper_price"],
        "price_source": row["price_source"],
        "note": row["note"],
        "meta": row["meta"],
    }, separators=(",", ":"))
    tag = "ps"
    while f"${tag}$" in body:
        tag += "x"
    return f"select public.steward_record_paper_signal(${tag}${body}${tag}$::jsonb);"


def report(rows: list[dict]) -> dict:
    by_rule: dict[str, dict] = {}
    for row in rows:
        bucket = by_rule.setdefault(row["rule_id"], {"buy": 0, "sell": 0, "flat": 0, "missing_price": 0})
        bucket[row["action"]] = bucket.get(row["action"], 0) + 1
        if row["action"] in {"buy", "sell"} and row.get("paper_price") is None:
            bucket["missing_price"] += 1
    return {"signals": len(rows), "by_rule": by_rule, "paper_only": True}


def record(day: date, events: list[dict], *, journal: Path, nominees: dict, execute: bool) -> dict:
    rows = decide(day, events, nominees, read_journal(journal))
    fresh = append_journal(journal, rows)
    statements = [sql_for(row) for row in rows]
    wrote = []
    if execute:
        sys.path.insert(0, str(HERE))
        from steward_rpc import call
        for row in fresh:
            wrote.append(call("quantanamo", "steward_record_paper_signal", {
                "session_date": row["session_date"],
                "rule_id": row["rule_id"],
                "symbol": row["symbol"],
                "action": row["action"],
                "paper_price": row["paper_price"],
                "price_source": row["price_source"],
                "note": row["note"],
                "meta": row["meta"],
            }))
    return {"day": day.isoformat(), "rows": rows, "new": len(fresh), "sql": statements, "ledger": wrote, "paper_only": True}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Paper tracker for the locked phase-3 rules.")
    sub = parser.add_subparsers(dest="command", required=True)
    rec = sub.add_parser("record")
    rec.add_argument("--day", required=True)
    rec.add_argument("--events", type=Path)
    rec.add_argument("--journal", type=Path, default=JOURNAL)
    rec.add_argument("--execute", action="store_true")
    rep = sub.add_parser("report")
    rep.add_argument("--journal", type=Path, default=JOURNAL)
    args = parser.parse_args(argv)
    if args.command == "report":
        print(json.dumps(report(read_journal(args.journal)), indent=2))
        return 0
    events = []
    if args.events:
        payload = json.loads(args.events.read_text())
        events = payload if isinstance(payload, list) else payload.get("events") or []
    out = record(_day(args.day), events, journal=args.journal, nominees=load_nominees(), execute=args.execute)
    print(json.dumps(out, indent=2, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
