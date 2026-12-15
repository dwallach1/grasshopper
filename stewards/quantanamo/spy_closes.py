#!/usr/bin/env python3
"""Backfill and refresh official SPY daily closes from Yahoo's chart.

No API key. The close is the unadjusted session close. A null close is a
missing session and is skipped. Nothing is interpolated. Re-running writes
only rows whose close changed.

    python3 stewards/quantanamo/spy_closes.py --dry-run
    python3 stewards/quantanamo/spy_closes.py

The write is public.upsert_benchmark_closes as quantanamo_worker, the same
steward_rpc path as the other box scripts. Schedule the second command after
the cash close.
"""
from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

STEWARD = "quantanamo"
SOURCE = "yahoo_chart"
SYMBOL = "SPY"
NY = ZoneInfo("America/New_York")
CHART = "https://query1.finance.yahoo.com/v8/finance/chart/SPY"


def session_date(stamp: int) -> str:
    return datetime.fromtimestamp(int(stamp), tz=NY).date().isoformat()


def closes_from_chart(payload: dict) -> list[dict]:
    """Official closes only. A null close, a non-positive close, or a bad stamp is skipped."""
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
            price = float(closes[index])
            day = session_date(int(stamp))
        except (TypeError, ValueError, OSError):
            continue
        if not price > 0 or day in seen:
            continue
        seen.add(day)
        rows.append({"session_date": day, "close": f"{price:.6f}".rstrip("0").rstrip(".")})
    rows.sort(key=lambda row: row["session_date"])
    return rows


def fetch_chart(years: int = 10) -> dict:
    end = datetime.now(timezone.utc) + timedelta(days=2)
    start = end - timedelta(days=365 * years)
    url = f"{CHART}?period1={int(start.timestamp())}&period2={int(end.timestamp())}&interval=1d&events=div%7Csplit"
    request = urllib.request.Request(url, headers={"User-Agent": "grasshopper-quantanamo/spy", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read()
    except urllib.error.HTTPError as exc:
        raise SystemExit(f"yahoo chart HTTP {exc.code}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise SystemExit(f"yahoo chart {type(exc).__name__}") from None
    try:
        return json.loads(body.decode() or "{}")
    except ValueError as exc:
        raise SystemExit("yahoo chart response is not JSON") from exc


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write official SPY closes.")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--years", type=int, default=10)
    args = parser.parse_args(argv)
    rows = closes_from_chart(fetch_chart(args.years))
    if args.dry_run:
        print(json.dumps({"symbol": SYMBOL, "seen": len(rows), "first": rows[0]["session_date"] if rows else None, "last": rows[-1]["session_date"] if rows else None}))
        return 0
    from steward_rpc import call
    result = call(STEWARD, "upsert_benchmark_closes", {"symbol": SYMBOL, "source": SOURCE, "rows": rows})
    print(json.dumps(result, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
