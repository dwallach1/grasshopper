#!/usr/bin/env python3
"""+1, +5, and +20 official closes after a QUANTANAMO equity pass.

The count is Yahoo daily bars after the pass's New York date. A missing bar
is not replaced by a later one and is not interpolated. pass_reason is the
stored reason with whitespace collapsed; a pass with no reason is left null.

    python3 pass_later.py --dry-run
    python3 pass_later.py
"""
from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

STEWARD = "quantanamo"
NY = ZoneInfo("America/New_York")
HORIZONS = (1, 5, 20)


def session_date(stamp: int) -> str:
    return datetime.fromtimestamp(int(stamp), tz=NY).date().isoformat()


def closes_from_chart(payload: dict) -> list[dict]:
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not isinstance(result, dict):
        return []
    stamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    closes = quote.get("close") if isinstance(quote, dict) else None
    if not isinstance(closes, list):
        return []
    rows = []
    seen = set()
    for index, stamp in enumerate(stamps):
        if index >= len(closes) or closes[index] is None:
            continue
        try:
            price = Decimal(str(float(closes[index])))
            day = session_date(int(stamp))
        except (TypeError, ValueError, OSError):
            continue
        if price <= 0 or day in seen:
            continue
        seen.add(day)
        text = format(price, "f")
        if "." in text:
            text = text.rstrip("0").rstrip(".")
        rows.append({"session_date": day, "close": text or "0"})
    rows.sort(key=lambda row: row["session_date"])
    return rows


def decision_day(decided_at: str) -> str | None:
    text = str(decided_at).replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(NY).date().isoformat()


def later_marks(decided_at: str, bars: list[dict]) -> list[dict]:
    """The 1st, 5th, and 20th official sessions strictly after the pass."""
    day = decision_day(decided_at)
    if not day:
        return []
    after = [bar for bar in bars if str(bar.get("session_date") or "") > day and _positive(bar.get("close"))]
    found = []
    for sessions in HORIZONS:
        index = sessions - 1
        if index >= len(after):
            continue
        bar = after[index]
        found.append({
            "sessions": str(sessions),
            "session_date": bar["session_date"],
            "close": str(bar["close"]),
            "observed_at": _close_stamp(bar["session_date"]),
        })
    return found


def _close_stamp(day: str) -> str:
    year, month, dom = (int(part) for part in day.split("-"))
    hour = 13 if day in {"2026-11-27", "2026-12-24", "2027-11-26", "2028-07-03", "2028-11-24"} else 16
    local = datetime(year, month, dom, hour, 0, tzinfo=NY)
    return local.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _positive(value) -> bool:
    try:
        return Decimal(str(value)) > 0
    except Exception:
        return False


def fetch_chart(symbol: str, start: datetime) -> dict:
    end = datetime.now(timezone.utc) + timedelta(days=2)
    quoted = urllib.parse.quote(symbol, safe="")
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{quoted}"
        f"?period1={int(start.timestamp())}&period2={int(end.timestamp())}&interval=1d"
    )
    request = urllib.request.Request(url, headers={"User-Agent": "grasshopper-quantanamo/pass-later", "Accept": "application/json"})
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write +1/+5/+20 closes for equity passes.")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    from steward_rpc import call
    call(STEWARD, "steward_normalize_pass_reasons", {})
    passes = call(STEWARD, "steward_pass_mark_inputs", {})
    if not isinstance(passes, list):
        passes = []
    by_symbol: dict[str, list] = {}
    for row in passes:
        symbol = str(row.get("instrument") or "").upper()
        if symbol:
            by_symbol.setdefault(symbol, []).append(row)
    marks = []
    skipped = []
    for symbol, group in sorted(by_symbol.items()):
        days = [decision_day(str(row.get("decided_at") or "")) for row in group]
        days = [day for day in days if day]
        if not days:
            continue
        start = datetime.fromisoformat(min(days)).replace(tzinfo=NY)
        try:
            bars = closes_from_chart(fetch_chart(symbol, start))
        except RuntimeError as exc:
            skipped.append({"symbol": symbol, "error": str(exc)})
            continue
        for row in group:
            for mark in later_marks(str(row.get("decided_at") or ""), bars):
                marks.append({"decision_id": str(row.get("decision_id")), **mark})
    if args.dry_run:
        print(json.dumps({"passes": len(passes), "marks": len(marks), "skipped_symbols": skipped}))
        return 0
    result = call(STEWARD, "upsert_decision_session_marks", {"rows": marks}) if marks else {"seen": 0, "written": 0}
    print(json.dumps({"result": result, "skipped_symbols": skipped}, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
