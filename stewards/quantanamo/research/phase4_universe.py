"""Point-in-time S&P 500, S&P 400, and S&P 600 membership from the vendored pitindex files."""
from __future__ import annotations

import csv
from datetime import date, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
UNIVERSE = HERE / "universe"
BLOCKED = frozenset({"PLTR"})


def _day(value: str) -> date:
    return datetime.strptime(value[:10], "%Y-%m-%d").date()


def _ticker(value: str) -> str:
    return value.upper().replace(".", "-").strip()


class Membership:
    def __init__(self, index: str):
        if index not in {"sp500", "sp400", "sp600"}:
            raise ValueError(index)
        with (UNIVERSE / f"{index}_seed.csv").open() as handle:
            seed_rows = list(csv.DictReader(handle))
        if not seed_rows:
            raise RuntimeError(f"{index} seed is empty")
        start = _day(seed_rows[0]["effective_date"])
        members = {_ticker(row["ticker"]) for row in seed_rows} - BLOCKED
        changes = []
        with (UNIVERSE / f"{index}_changes.csv").open() as handle:
            change_rows = list(csv.DictReader(handle))
        for row in change_rows:
            if str(row.get("reason") or "").startswith("reconciliation:"):
                continue
            action = row["action"]
            if action not in {"added", "removed"}:
                continue
            ticker = _ticker(row["ticker"])
            if ticker in BLOCKED:
                continue
            changes.append((_day(row["date"]), action, ticker))
        changes.sort()
        self.dates = [start]
        self.states = [frozenset(members)]
        for day, action, ticker in changes:
            if day < start:
                continue
            nxt = set(members)
            if action == "added":
                nxt.add(ticker)
            else:
                nxt.discard(ticker)
            if nxt == members and day == self.dates[-1]:
                continue
            members = nxt
            if day == self.dates[-1]:
                self.states[-1] = frozenset(members)
            else:
                self.dates.append(day)
                self.states.append(frozenset(members))

    def on(self, day: date) -> frozenset[str]:
        if day < self.dates[0]:
            return frozenset()
        lo, hi = 0, len(self.dates) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if self.dates[mid] <= day:
                lo = mid
            else:
                hi = mid - 1
        return self.states[lo]

    def ever(self, start: date, end: date) -> list[str]:
        seen = set(self.on(start))
        for day, state in zip(self.dates, self.states):
            if start < day <= end:
                seen |= set(state)
        seen -= BLOCKED
        return sorted(seen)
