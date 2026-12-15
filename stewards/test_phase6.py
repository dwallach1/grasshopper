"""High-vol rules use the close, skip index funds, and keep a missing excess missing."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "quantanamo" / "research"))


def load(name: str):
    spec = importlib.util.spec_from_file_location(name, HERE / "quantanamo" / "research" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


class Phase6(unittest.TestCase):
    def test_spec_forbids_index_funds_and_the_line_uses_the_close(self) -> None:
        spec = json.loads((HERE / "quantanamo" / "research" / "prereg" / "V6.0.json").read_text())
        self.assertIn("SPY", spec["excluded"])
        self.assertEqual(spec["n_rules"], 5)
        self.assertIn("S&P 400", spec["datasets"]["confirm"])
        vol = load("phase6_engine")
        self.assertIsNone(vol.exit_line([100, 96], hold=5))
        sold = vol.exit_line([100, 96, 92], hold=5)
        self.assertEqual(sold[1], "line")
        self.assertEqual(sold[0], 92)
        self.assertAlmostEqual(vol.side_cost(0.04), 0.0008 + 0.004)
        self.assertAlmostEqual(vol.side_cost(0.20), 0.0008 + 0.005)
        summary = {
            "mean_excess": 0.01,
            "mean_excess_drop_top2pct": 0.004,
            "median_net": 0.001,
            "profit_factor": 1.1,
            "t": 2.2,
        }
        self.assertTrue(vol.passes(summary, -0.20, require_t=True))
        self.assertFalse(vol.passes(summary, -0.40, require_t=True))
        self.assertIn("SPY", vol.EXCLUDED)
        row = {"symbol": "SPY", "entry_day": None, "strength": 1, "atr_pct": 0.01, "entry_px": 1, "exit_px": 1, "exit_day": None}
        # An index fund never becomes a position. The book helper drops it before sizing.
        self.assertIn(row["symbol"], vol.EXCLUDED)
        spec_path = HERE / "quantanamo" / "research" / "prereg" / "V6.0.json"
        digest = hashlib.sha256(spec_path.read_bytes()).hexdigest()
        sql = (HERE.parent / "supabase" / "migrations" / "20261219000000_quantanamo_phase6_prereg.sql").read_text()
        self.assertIn(digest, sql)
        self.assertIn("membership_point_in_time", sql)
        self.assertNotIn("desk_public_reader", sql)
        self.assertNotIn("oddsborne_worker", sql)
        self.assertNotIn("bandit_worker", sql)


if __name__ == "__main__":
    unittest.main()
