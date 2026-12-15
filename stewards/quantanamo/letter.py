#!/usr/bin/env python3
"""Write one end-of-day letter. The body is the routine's text.

Numbers are not accepted on the command line. append_daily_letter copies
them from book_daily_state, or stores null when that session is not there.
There is no backfill: a letter that was not written does not get one.

    python3 letter.py --session 2026-12-15 --body "Dear David — ..."
    python3 letter.py --session 2026-12-15 --body "..." --dry-run
"""
from __future__ import annotations

import argparse
import json

STEWARD = "quantanamo"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write one daily letter.")
    parser.add_argument("--session", required=True)
    parser.add_argument("--body", required=True)
    parser.add_argument("--run-id", default="")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    body = " ".join(args.body.split())
    if not body or len(body) > 1600:
        raise SystemExit("body must be 1 to 1600 characters")
    payload = {"steward": STEWARD, "session_date": args.session, "body": body}
    if args.run_id:
        payload["run_id"] = args.run_id
    if args.dry_run:
        print(json.dumps(payload))
        return 0
    from steward_rpc import call
    print(json.dumps(call(STEWARD, "append_daily_letter", payload), default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
