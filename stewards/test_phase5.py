"""The core-satellite book cannot spend the SPY floor or take a ninth lot."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "quantanamo" / "research"))


def load(name: str):
    path = HERE / "quantanamo" / "research" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def market(days: int = 12):
    engine = load("phase4_engine")
    start = date(2014, 6, 2)
    sessions = [start + timedelta(days=i) for i in range(days)]
    bars = {"SPY": {}, "AAA": {}, "BBB": {}}
    for i, day in enumerate(sessions):
        px = 100 + i
        for symbol in bars:
            bars[symbol][day] = {
                "open": px, "high": px + 1, "low": px - 1, "close": px, "adj": px, "volume": 1_000_000,
            }
    return engine.Market(bars), sessions


class Phase5(unittest.TestCase):
    def test_spec_is_frozen_and_spy_is_not_trimmed_through_the_floor(self) -> None:
        spec = json.loads((HERE / "quantanamo" / "research" / "prereg" / "C5.0.json").read_text())
        self.assertEqual(spec["excluded"], ["PLTR"])
        self.assertEqual(spec["n_variants"], 6)
        self.assertIn("beat B", spec["gate"])
        book = load("phase5_book")
        mkt, sessions = market()
        event = {
            "symbol": "AAA", "signal_day": sessions[1], "entry_day": sessions[1],
            "exit_day": sessions[4], "entry_px": 101, "exit_px": 90, "yoy": 0.2, "top_decile": False,
        }
        held = book.simulate(mkt, [event], variant="A", window=(sessions[0], sessions[-1]))
        self.assertGreater(held["end"], 4700)
        self.assertEqual(held["buys"], 0)
        core = book.simulate(mkt, [event], variant="C50", window=(sessions[0], sessions[-1]))
        self.assertEqual(core["buys"], 1)
        skipped = book.simulate(mkt, [event], variant="D50", window=(sessions[0], sessions[-1]))
        self.assertEqual(skipped["buys"], 0)
        crowded = []
        for i, symbol in enumerate(["AAA", "BBB"] + [f"N{n}" for n in range(7)]):
            crowded.append({
                "symbol": symbol, "signal_day": sessions[1], "entry_day": sessions[1],
                "exit_day": sessions[3], "entry_px": 50, "exit_px": 55, "yoy": 0.1, "top_decile": True,
            })
        # Names without bars are marked at entry. The lot cap is still 8.
        capped = book.simulate(mkt, crowded, variant="B", window=(sessions[0], sessions[-1]))
        self.assertEqual(capped["buys"], 6)
        refused = dict(event)
        refused["symbol"] = "PLTR"
        none = book.simulate(mkt, [refused], variant="B", window=(sessions[0], sessions[-1]))
        self.assertEqual(none["buys"], 0)
        spec_path = HERE / "quantanamo" / "research" / "prereg" / "C5.0.json"
        digest = hashlib.sha256(spec_path.read_bytes()).hexdigest()
        sql = (HERE.parent / "supabase" / "migrations" / "20261218200000_quantanamo_phase5_prereg.sql").read_text()
        self.assertIn(digest, sql)
        self.assertIn("membership_point_in_time", sql)
        self.assertNotIn("desk_public_reader", sql)
        self.assertNotIn("oddsborne_worker", sql)
        self.assertNotIn("bandit_worker", sql)


if __name__ == "__main__":
    unittest.main()
