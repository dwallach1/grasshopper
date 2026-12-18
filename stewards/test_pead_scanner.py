"""Dependency-free unit tests for stewards/quantanamo/pead_scanner.py."""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _load_scanner():
    path = HERE / "quantanamo" / "pead_scanner.py"
    spec = importlib.util.spec_from_file_location("quantanamo_pead_scanner", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


ps = _load_scanner()


def _make_bars(n: int = 25, base_close: float = 100.0, daily_range: float = 3.0, volume: int = 1_500_000):
    bars = []
    for i in range(n):
        c = base_close + (i % 3) * 0.5
        bars.append({
            "date": f"2026-11-{i + 1:02d}",
            "open": c - 0.5,
            "high": c + daily_range / 2,
            "low": c - daily_range / 2,
            "close": c,
            "volume": volume,
        })
    return bars


class TestPeadScanner(unittest.TestCase):
    def setUp(self):
        self.account = {"nav": 10000.0, "cash": 5000.0, "buying_power": 15000.0}
        self.bars = _make_bars(25, base_close=100.0, daily_range=3.0, volume=1_500_000)

    def test_qualifying_gap_and_go_surprise(self):
        payload = {
            "as_of": "2026-12-18T14:35:00Z",
            "account": self.account,
            "spy_day0_ret_pct": 0.4,
            "candidates": [
                {
                    "symbol": "JBL",
                    "timing": "am",
                    "eps_actual": 4.96,
                    "eps_estimate": 3.95,
                    "prev_close": 237.56,
                    "day0_open": 287.08,
                    "last_price": 289.50,
                    "day0_volume": 4_700_000,
                    "market_cap": 30_000_000_000,
                    "bars": _make_bars(25, base_close=237.0, daily_range=7.5, volume=1_500_000),
                },
                {
                    "symbol": "KMX",
                    "timing": "am",
                    "eps_actual": 0.76,
                    "eps_estimate": 0.40,
                    "prev_close": 50.0,
                    "day0_open": 56.50,
                    "last_price": 57.10,
                    "day0_volume": 4_500_000,
                    "market_cap": 8_000_000_000,
                    "bars": _make_bars(25, base_close=50.0, daily_range=2.0, volume=1_500_000),
                },
            ],
        }
        out = ps.scan_candidates(payload)
        self.assertEqual(out["rule_id"], "day0_open_chase_large_surprise_gap_v1")
        self.assertEqual(out["strategy_test_id"], 82)
        self.assertEqual(out["summary"]["enter_count"], 2)
        self.assertEqual(out["summary"]["skip_count"], 0)
        # KMX has +90% surprise (gets >=50% bonus) vs JBL +25.57% surprise (+20.85% gap bonus)
        symbols = [r["symbol"] for r in out["enter"]]
        self.assertEqual(set(symbols), {"JBL", "KMX"})
        for r in out["enter"]:
            self.assertEqual(r["decision"], "enter")
            self.assertLess(r["invalidation_line"], r["entry_price"])
            self.assertGreater(r["sizing"]["shares"], 0)
            self.assertEqual(r["hold_horizon"]["primary"], "day0_rth_close")

    def test_red_open_and_post_open_fade_rejection(self):
        payload = {
            "account": self.account,
            "candidates": [
                {
                    "symbol": "FADE",
                    "eps_actual": 1.50,
                    "eps_estimate": 1.00,
                    "prev_close": 100.0,
                    "day0_open": 112.0,
                    "last_price": 109.50,  # faded below open
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                },
                {
                    "symbol": "REDO",
                    "eps_actual": 1.50,
                    "eps_estimate": 1.00,
                    "prev_close": 100.0,
                    "day0_open": 98.0,  # red open
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                },
            ],
        }
        out = ps.scan_candidates(payload)
        self.assertEqual(out["summary"]["enter_count"], 0)
        self.assertEqual(out["summary"]["skip_count"], 2)
        by_sym = {r["symbol"]: r for r in out["skip"]}
        self.assertIn("red_open_or_fade", by_sym["FADE"]["reasons"])
        self.assertIn("red_open_or_fade", by_sym["REDO"]["reasons"])

    def test_insufficient_surprise_and_tiny_estimate_rejection(self):
        payload = {
            "account": self.account,
            "candidates": [
                {
                    "symbol": "SMALLS",
                    "eps_actual": 1.15,
                    "eps_estimate": 1.00,  # +15% < +20%
                    "prev_close": 100.0,
                    "day0_open": 110.0,
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                },
                {
                    "symbol": "TINYE",
                    "eps_actual": 0.06,
                    "eps_estimate": 0.02,  # |est| < 0.05
                    "prev_close": 100.0,
                    "day0_open": 110.0,
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                },
                {
                    "symbol": "MISS",
                    "eps_actual": 0.90,
                    "eps_estimate": 1.00,
                    "prev_close": 100.0,
                    "day0_open": 110.0,
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                },
                {
                    "symbol": "LOWGAP",
                    "eps_actual": 1.50,
                    "eps_estimate": 1.00,
                    "prev_close": 100.0,
                    "day0_open": 106.0,  # +6% < +8%
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                },
            ],
        }
        out = ps.scan_candidates(payload)
        self.assertEqual(out["summary"]["enter_count"], 0)
        by_sym = {r["symbol"]: r["reasons"] for r in out["skip"]}
        self.assertIn("surprise_below_20pct", by_sym["SMALLS"])
        self.assertIn("tiny_estimate", by_sym["TINYE"])
        self.assertIn("not_beat", by_sym["MISS"])
        self.assertIn("gap_below_8pct", by_sym["LOWGAP"])

    def test_equal_risk_sizing_math_and_no_margin(self):
        # NAV = 10,000, risk_pct_nav = 0.01 -> target_risk = $100
        # Entry = 100, line = 95 -> stop_dist = $5 -> raw_shares = 20, raw_notional = $2000
        # max_pos_pct_nav = 0.15 -> max_notional = $1500 -> capped to 15 shares, actual_risk = $75
        sz = ps.compute_equal_risk_size(
            entry_price=100.0,
            invalidation_line=95.0,
            nav=10000.0,
            cash=5000.0,
            buying_power=20000.0,
            risk_pct_nav=0.01,
            max_pos_pct_nav=0.15,
        )
        self.assertAlmostEqual(sz["notional_usd"], 1500.0, places=2)
        self.assertAlmostEqual(sz["shares"], 15.0, places=4)
        self.assertAlmostEqual(sz["risk_dollars"], 75.0, places=2)

        # Cash-constrained (no margin even when buying_power > cash)
        sz_cash = ps.compute_equal_risk_size(
            entry_price=100.0,
            invalidation_line=95.0,
            nav=10000.0,
            cash=400.0,
            buying_power=20000.0,
            risk_pct_nav=0.01,
            max_pos_pct_nav=0.15,
        )
        self.assertAlmostEqual(sz_cash["notional_usd"], 400.0, places=2)
        self.assertAlmostEqual(sz_cash["shares"], 4.0, places=4)

    def test_pltr_hard_blocked(self):
        payload = {
            "account": self.account,
            "candidates": [
                {
                    "symbol": "pltr",
                    "eps_actual": 2.00,
                    "eps_estimate": 1.00,
                    "prev_close": 50.0,
                    "day0_open": 60.0,
                    "last_price": 62.0,
                    "market_cap": 100_000_000_000,
                    "bars": self.bars,
                },
            ],
        }
        out = ps.scan_candidates(payload)
        self.assertEqual(out["summary"]["enter_count"], 0)
        self.assertEqual(out["summary"]["skip_count"], 1)
        self.assertEqual(out["skip"][0]["symbol"], "PLTR")
        self.assertEqual(out["skip"][0]["reasons"], ["restricted_symbol"])

    def test_cli_json_and_text_output(self):
        payload = {
            "as_of": "2026-12-18",
            "account": self.account,
            "candidates": [
                {
                    "symbol": "SANM",
                    "eps_actual": 1.80,
                    "eps_estimate": 1.20,
                    "prev_close": 100.0,
                    "day0_open": 112.0,
                    "market_cap": 5_000_000_000,
                    "bars": self.bars,
                }
            ],
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tf:
            json.dump(payload, tf)
            path = tf.name
        proc = subprocess.run(
            [sys.executable, str(HERE / "quantanamo" / "pead_scanner.py"), "-i", path, "--format", "json"],
            check=True,
            capture_output=True,
            text=True,
        )
        parsed = json.loads(proc.stdout)
        self.assertEqual(parsed["summary"]["enter_count"], 1)
        self.assertEqual(parsed["enter"][0]["symbol"], "SANM")


if __name__ == "__main__":
    unittest.main()
