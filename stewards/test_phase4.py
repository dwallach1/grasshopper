"""Phase 4 specs stay frozen, stops use the close, and confirmation is locked until the dev gate."""
from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE / "quantanamo" / "research"))


def load(rel: str, name: str):
    spec = importlib.util.spec_from_file_location(name, HERE / rel)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


class Phase4(unittest.TestCase):
    def test_specs_are_frozen_and_small(self) -> None:
        prereg = HERE / "quantanamo" / "research" / "prereg"
        for spec_id in ("R1.0", "I1.0", "S1.0", "P1.0"):
            doc = json.loads((prereg / f"{spec_id}.json").read_text())
            self.assertEqual(doc["spec_id"], spec_id)
            self.assertLessEqual(len(doc["arms_allowed"]), 6)
            self.assertEqual(doc["excluded"], ["PLTR"])
            self.assertEqual(doc["datasets"]["forward_start"], "2026-12-21")
            self.assertIn("SP500 2010-01-01", doc["datasets"]["dev"])
            self.assertIn("SP400 2019-01-01", doc["datasets"]["confirm"])
        self.assertIn("No confirmation look has been taken.", (prereg / "LOOKS.md").read_text())

    def test_membership_drops_pltr_and_reconciliation_backfills(self) -> None:
        mod = load("quantanamo/research/phase4_universe.py", "qnt_phase4_universe")
        book = mod.Membership("sp500")
        members = book.on(date(2014, 6, 2))
        self.assertNotIn("PLTR", members)
        self.assertNotIn("SKYD", members)
        self.assertIn("AAPL", members)
        self.assertGreater(len(members), 450)
        self.assertLess(len(members), 520)

    def test_stop_uses_the_close_and_cost_is_sixteen_bp(self) -> None:
        engine = load("quantanamo/research/phase4_engine.py", "qnt_phase4_engine")
        stats = load("quantanamo/research/phase4_stats.py", "qnt_phase4_stats")
        bars = [
            {"day": "2024-01-02", "close": 96, "adj": 96, "low": 90},
            {"day": "2024-01-03", "close": 92, "adj": 92, "low": 91},
        ]
        held = engine.exit_on_close(100, bars[:1], hold=5, stop=0.93)
        self.assertIsNone(held)
        sold = engine.exit_on_close(100, bars, hold=5, stop=0.93)
        self.assertIsNotNone(sold)
        assert sold is not None
        self.assertEqual(sold[1], "stop")
        self.assertEqual(sold[2], "2024-01-03")
        self.assertEqual(engine.parse_day("30-MAR-2010"), date(2010, 3, 30))
        self.assertEqual(engine.parse_day("2010-03-30"), date(2010, 3, 30))
        self.assertAlmostEqual(stats.net_return(100, 100, 8), -0.0016, places=6)
        self.assertFalse(stats.sleeve_dev_gate({"n": 10, "mean": 0.01, "median": 0.01, "mean_ex_top2": 0.01}))
        self.assertTrue(stats.sleeve_dev_gate({"n": 40, "mean": 0.01, "median": 0.0, "mean_ex_top2": 0.004}))

    def test_confirmation_stays_shut_and_defaults_do_not_move(self) -> None:
        phase4 = load("quantanamo/research/phase4.py", "qnt_phase4_cli")
        with self.assertRaises(RuntimeError):
            phase4.confirmation_allowed({"confirmation_used": False, "specs": {"R1.0": {"dev_pass": False}}})
        flags = load("quantanamo/rule_flags.py", "qnt_flags_phase4")
        self.assertEqual(flags.DEFAULT_RANK, "live")
        self.assertEqual(flags.DEFAULT_EXIT, "structural")
        sql = (ROOT / "supabase" / "migrations" / "20261215200000_quantanamo_prereg.sql").read_text()
        schema = (ROOT / "supabase" / "schemas" / "124_quantanamo_prereg.sql").read_text()
        self.assertEqual(sql, schema)
        self.assertIn("security invoker", sql)
        self.assertIn("membership_point_in_time", sql)
        self.assertIn("504c781db2e07f686acd1c9c71fc6294ecb06f6f767c38ef33f9d7894d68f8ad", sql)
        self.assertEqual(sql.count("create policy quantanamo_worker_select"), 2)
        self.assertEqual(sql.count("create policy quantanamo_worker_insert"), 2)
        self.assertNotRegex(sql.lower(), r"create policy[^;]*for (update|delete|all)")
        for role in ("desk_public_reader", "oddsborne_worker", "bandit_worker"):
            for line in sql.splitlines():
                lowered = line.lower()
                if role in lowered and "grant" in lowered and "revoke" not in lowered:
                    self.fail(line)
        allow = (ROOT / "supabase" / "functions" / "steward-rpc" / "index.ts").read_text()
        self.assertIn("steward_record_edge_test", allow.split("oddsborne_worker", 1)[0])
        self.assertNotIn("steward_record_edge_test", allow.split("oddsborne_worker", 1)[1])
        forward = load("quantanamo/phase4_forward.py", "qnt_phase4_forward")
        with self.assertRaises(RuntimeError):
            forward.record(date(2026, 12, 16), [], [])
        empty = forward.record(date(2026, 12, 21), [], [])
        self.assertEqual(empty["rows"], [])
        with self.assertRaises(RuntimeError):
            forward.record(date(2026, 12, 21), [{"symbol": "PLTR"}], [{"id": "R1.0"}])


if __name__ == "__main__":
    unittest.main()
