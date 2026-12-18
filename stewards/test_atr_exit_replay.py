"""Dependency-free unit tests for stewards/quantanamo/atr_exit_replay.py."""
from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _load_replay():
    path = HERE / "quantanamo" / "atr_exit_replay.py"
    spec = importlib.util.spec_from_file_location("quantanamo_atr_exit_replay", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


ar = _load_replay()


def _synthetic_bars(start_prices: list[tuple[str, float, float, float, float]]):
    return [
        {"date": d, "open": o, "high": h, "low": l, "close": c, "volume": 1_000_000}
        for d, o, h, l, c in start_prices
    ]


class TestAtrExitReplay(unittest.TestCase):
    def test_be_delay_and_monotonic_atr_trail(self):
        # 15 warm-up bars with ~$2 range so ATR14 ~ $2.0
        bars = []
        for i in range(1, 16):
            bars.append({"date": f"2026-10-{i:02d}", "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.0, "volume": 1_000_000})
        # Entry on 2026-10-16 at 100, initial line 93 (R = $7)
        # +1.5R = 110.5, +2.0R = 114.0
        bars.extend(_synthetic_bars([
            ("2026-10-16", 100.0, 102.0, 99.0, 101.0),   # entry day
            ("2026-10-17", 102.0, 111.0, 101.0, 110.0),  # hits +1.57R -> Variant A activates BE/trail, Variant B stays at 93
            ("2026-10-18", 109.0, 109.5, 99.5, 108.0),   # dips to 99.5 -> Variant A stops at 100.0 (or trail), Variant B survives!
            ("2026-10-19", 109.0, 120.0, 108.5, 119.0),  # rips to 119 -> Variant B captures it
        ]))
        trade = {
            "id": "t1",
            "symbol": "TEST",
            "opened_at": "2026-10-16",
            "closed_at": "2026-10-18",
            "entry_price": 100.0,
            "quantity": 10.0,
            "cost": 1000.0,
            "initial_line": 93.0,
            "realized_pnl": 0.0,
        }
        var_a = ar.VARIANTS[0]
        var_b = ar.VARIANTS[1]
        res_a = ar.simulate_trade(trade, bars, var_a)
        res_b = ar.simulate_trade(trade, bars, var_b)

        self.assertTrue(res_a["be_activated"])
        self.assertEqual(res_a["exit_reason"], "atr_trail_stop")
        self.assertGreaterEqual(res_a["exit_price"], 100.0)
        # Variant B survived the 99.5 dip because BE didn't trigger until +2.0R (114.0)
        self.assertEqual(res_b["exit_reason"], "mark_to_market_end")
        self.assertAlmostEqual(res_b["exit_price"], 119.0, places=2)
        self.assertGreater(res_b["pnl"], res_a["pnl"])

    def test_gap_down_fills_at_open_not_stop(self):
        bars = []
        for i in range(1, 16):
            bars.append({"date": f"2026-10-{i:02d}", "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.0, "volume": 1_000_000})
        bars.extend(_synthetic_bars([
            ("2026-10-16", 100.0, 101.0, 99.0, 100.0),
            ("2026-10-17", 80.0, 82.0, 78.0, 81.0),  # gap down well below 93 stop
        ]))
        trade = {
            "id": "t2",
            "symbol": "GAPDN",
            "opened_at": "2026-10-16",
            "closed_at": "2026-10-17",
            "entry_price": 100.0,
            "quantity": 10.0,
            "cost": 1000.0,
            "initial_line": 93.0,
            "realized_pnl": -200.0,
        }
        res = ar.simulate_trade(trade, bars, ar.VARIANTS[0])
        self.assertEqual(res["exit_reason"], "initial_stop_gap_open")
        self.assertAlmostEqual(res["exit_price"], 80.0, places=2)
        self.assertAlmostEqual(res["pnl"], -200.0, places=2)

    def test_variant_c_gap_up_20pct_open_scale_out(self):
        bars = []
        for i in range(1, 16):
            bars.append({"date": f"2026-10-{i:02d}", "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.0, "volume": 1_000_000})
        bars.extend(_synthetic_bars([
            ("2026-10-16", 100.0, 101.0, 99.0, 100.0),   # entry
            ("2026-10-17", 125.0, 127.0, 118.0, 124.0),  # +25% open gap -> 50% sold at 125.0
            ("2026-10-18", 124.0, 130.0, 123.0, 129.0),
        ]))
        trade = {
            "id": "t3",
            "symbol": "GUP",
            "opened_at": "2026-10-16",
            "closed_at": "2026-10-17",
            "entry_price": 100.0,
            "quantity": 10.0,
            "cost": 1000.0,
            "initial_line": 93.0,
            "realized_pnl": 150.0,
        }
        res_c = ar.simulate_trade(trade, bars, ar.VARIANTS[2])
        self.assertTrue(res_c["gap_scaled"])
        self.assertEqual(len(res_c["fills"]), 2)
        self.assertEqual(res_c["fills"][0]["reason"], "gap_open_scale_out_50pct")
        self.assertAlmostEqual(res_c["fills"][0]["qty"], 5.0, places=4)
        self.assertAlmostEqual(res_c["fills"][0]["price"], 125.0, places=2)
        # Blended exit = (5 * 125 + 5 * 129) / 10 = 127.0 -> PnL = +270
        self.assertAlmostEqual(res_c["pnl"], 270.0, places=2)

    def test_restricted_symbol_rejected(self):
        with self.assertRaises(ValueError):
            ar.simulate_trade(
                {"symbol": "PLTR", "opened_at": "2026-10-16", "entry_price": 100.0, "quantity": 1.0, "cost": 100.0, "initial_line": 93.0},
                [],
                ar.VARIANTS[0],
            )


if __name__ == "__main__":
    unittest.main()
