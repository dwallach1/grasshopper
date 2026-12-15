"""Filing entries wait for the acceptance clock, and the spec names an unspent confirm set."""
from __future__ import annotations

import hashlib
import json
import sys
import unittest
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "quantanamo" / "research"))
import phase7_events as events  # noqa: E402

ET = ZoneInfo("America/New_York")


class Phase7(unittest.TestCase):
    def setUp(self) -> None:
        self.sessions = [date(2024, 6, 3), date(2024, 6, 4), date(2024, 6, 5)]
        self.index = {day: i for i, day in enumerate(self.sessions)}

    def test_the_clock_never_uses_a_price_from_before_acceptance(self) -> None:
        spec = json.loads((HERE / "quantanamo" / "research" / "prereg" / "E7.0.json").read_text())
        self.assertIn("S&P 600", spec["confirm"])
        self.assertIn("SPY", spec["excluded"])
        early = datetime(2024, 6, 3, 8, 0, tzinfo=ET)
        self.assertEqual(events.entry_choice(early, self.sessions, self.index), ("open", date(2024, 6, 3)))
        midday = datetime(2024, 6, 3, 11, 0, tzinfo=ET)
        self.assertEqual(events.entry_choice(midday, self.sessions, self.index), ("close", date(2024, 6, 3)))
        late = datetime(2024, 6, 3, 16, 5, tzinfo=ET)
        self.assertEqual(events.entry_choice(late, self.sessions, self.index), ("open", date(2024, 6, 4)))
        self.assertIsNone(events.entry_choice(None, self.sessions, self.index) if False else events.acceptance_stamp(""))

    def test_a_cluster_needs_two_owners_and_one_hundred_thousand(self) -> None:
        stamp = "2024-06-03T12:00:00.000Z"
        purchases = [
            {"symbol": "AAA", "accession": "a", "trans": date(2024, 6, 1), "value": 60_000, "plan": "",
             "owners": [{"cik": "1", "chief": False}]},
            {"symbol": "AAA", "accession": "b", "trans": date(2024, 6, 2), "value": 50_000, "plan": "",
             "owners": [{"cik": "2", "chief": True}]},
            {"symbol": "BBB", "accession": "c", "trans": date(2024, 6, 2), "value": 300_000, "plan": "",
             "owners": [{"cik": "3", "chief": True}]},
        ]
        accepted = {"a": stamp, "b": stamp, "c": stamp}
        e1, e2 = events.clusters(purchases, self.sessions, self.index, accepted)
        self.assertEqual(len(e1), 1)
        self.assertEqual(e1[0]["symbol"], "AAA")
        self.assertTrue(any(row["symbol"] == "BBB" for row in e2))
        self.assertFalse(any(row["symbol"] == "PLTR" for row in e1))
        spec_path = HERE / "quantanamo" / "research" / "prereg" / "E7.0.json"
        digest = hashlib.sha256(spec_path.read_bytes()).hexdigest()
        sql = (HERE.parent / "supabase" / "migrations" / "20261219120000_quantanamo_phase7_prereg.sql").read_text()
        self.assertIn(digest, sql)
        self.assertNotIn("desk_public_reader", sql)
        self.assertNotIn("oddsborne_worker", sql)
        self.assertNotIn("bandit_worker", sql)


if __name__ == "__main__":
    unittest.main()
