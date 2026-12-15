"""Shadow rank score. Fixture inputs only. The live sheet order does not read it."""
from __future__ import annotations

import importlib.util
import unittest
from datetime import date
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load(name: str):
    path = HERE / "quantanamo" / name
    spec = importlib.util.spec_from_file_location(name.replace(".py", ""), path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


class RankScore(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.mod = load("rank_score.py")
        cls.sheet = load("earnings_sheet.py")

    def test_breakdown_names_each_input_and_leaves_a_missing_one_out(self) -> None:
        row = self.mod.score_row(
            symbol="FIXT",
            beats=6,
            compared=6,
            off_52w=Decimal("0.35"),
            prior_rth=Decimal("0.09"),
            dollar_volume=Decimal("5000000"),
            implied_ratio=Decimal("1.8"),
            market_return=None,
        )
        self.assertFalse(row["live"])
        self.assertEqual(row["mode"], "shadow")
        names = [part["name"] for part in row["breakdown"]]
        self.assertEqual(names, ["beat_rate", "off_52w", "run_up", "liquidity", "implied_vs_realized"])
        self.assertEqual(row["missing"], ["regime"])
        self.assertIn("run_up_skip", row["flags"])
        self.assertIn("thin_liquidity", row["flags"])
        self.assertIn("implied_understated", row["flags"])
        # 6/6 is +1, 35% off the high is +0.5, +9% run-up is -0.75, thin book is -0.5, wide ratio is -0.25.
        self.assertEqual(row["score"], "0")

    def test_a_short_beat_history_stays_missing(self) -> None:
        row = self.mod.score_row(symbol="FIXT", beats=2, compared=3, off_52w=Decimal("0.02"))
        self.assertIn("beat_rate", row["missing"])
        self.assertIn("near_high", row["flags"])
        self.assertEqual(row["score"], "-0.5")

    def test_pltr_is_refused(self) -> None:
        row = self.mod.score_row(symbol="pltr", beats=6, compared=6, off_52w=Decimal("0.40"))
        self.assertEqual(row["refused"], "PLTR")
        self.assertIsNone(row["score"])
        self.assertFalse(row["live"])

    def test_sheet_order_ignores_the_shadow_score(self) -> None:
        sheet = self.sheet
        out = sheet.rank_document({
            "get_earnings_calendar": {"data": {"results": [
                {"symbol": "LOWQ", "eps": {"estimate": "1"}, "report": {"date": "2026-11-13", "timing": "pm"}},
                {"symbol": "HIGHQ", "eps": {"estimate": "1"}, "report": {"date": "2026-11-13", "timing": "pm"}},
                {"symbol": "PLTR", "eps": {"estimate": "1"}, "report": {"date": "2026-11-13", "timing": "pm"}},
            ]}},
            "get_earnings_results": {
                "LOWQ": {"data": {"results": [
                    {"symbol": "LOWQ", "eps": {"actual": "0.1", "estimate": "1"}, "report": {"date": f"2025-0{i}-15", "timing": "pm"}}
                    for i in range(1, 7)
                ]}},
                "HIGHQ": {"data": {"results": [
                    {"symbol": "HIGHQ", "eps": {"actual": "2", "estimate": "1"}, "report": {"date": f"2025-0{i}-15", "timing": "pm"}}
                    for i in range(1, 7)
                ]}},
            },
        })
        symbols = [row["symbol"] for row in out["rows"]]
        self.assertEqual(symbols[0], "HIGHQ")
        self.assertNotIn("PLTR", symbols)
        self.assertFalse(out["rows"][0]["shadow"]["live"])
        self.assertIn("shadow_score=", out["reason"])
        self.assertIn("does not change this order", out["reason"])
        import os
        os.environ["QUANTANAMO_RANK_RULE"] = "shadow"
        try:
            flagged = sheet.rank_document({
                "get_earnings_calendar": {
                    "data": {"results": [
                        {"symbol": "LOWQ", "eps": {"estimate": "1"}, "report": {"date": "2026-11-13", "timing": "pm"}},
                        {"symbol": "HIGHQ", "eps": {"estimate": "1"}, "report": {"date": "2026-11-13", "timing": "pm"}},
                    ]},
                },
                "get_earnings_results": {
                    "LOWQ": {"data": {"results": [
                        {"symbol": "LOWQ", "eps": {"actual": "0.1", "estimate": "1"}, "report": {"date": f"2025-0{i}-15", "timing": "pm"}}
                        for i in range(1, 7)
                    ]}},
                    "HIGHQ": {"data": {"results": [
                        {"symbol": "HIGHQ", "eps": {"actual": "2", "estimate": "1"}, "report": {"date": f"2025-0{i}-15", "timing": "pm"}}
                        for i in range(1, 7)
                    ]}},
                },
            })
        finally:
            os.environ.pop("QUANTANAMO_RANK_RULE", None)
        self.assertEqual(flagged["rows"][0]["symbol"], "HIGHQ")

    def test_saved_robinhood_replay_stays_shadow(self) -> None:
        # The bars are the 2026-12-15 Robinhood pull. This checks the replay, not a promotion.
        path = HERE / "quantanamo" / "research" / "replay.py"
        spec = importlib.util.spec_from_file_location("qnt_research_replay", path)
        replay = importlib.util.module_from_spec(spec)
        assert spec.loader is not None
        spec.loader.exec_module(replay)
        out = replay.evaluate(
            replay.HERE / "robinhood_day_bars.json",
            replay.HERE / "robinhood_earnings.json",
        )
        summary = out["summary"]
        self.assertFalse(summary["promote_shadow_rank"])
        self.assertFalse(summary["promote_ratchet"])
        self.assertFalse(summary["shadow_is_live"])
        self.assertGreater(summary["events"], 0)
        self.assertNotIn("PLTR", summary["names"])
        self.assertEqual(summary["implied_vs_realized"], "missing on every event")
        for event in out["events"]:
            self.assertNotEqual(event["symbol"], "PLTR")
            self.assertFalse(event["ratchet_live"])


class ExitRatchet(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.mod = load("exit_ratchet.py")

    def _bar(self, day, open_, high, low, close, **extra):
        return {"day": day, "open": open_, "high": high, "low": low, "close": close, **extra}

    def test_a_low_that_closes_back_above_the_line_still_exits(self) -> None:
        # Entry 100, structural line 93. The low prints 93 and the close is 99.
        row = self.mod.replay_structural(
            entry="100",
            bars=[self._bar("2026-11-13", "100", "101", "93", "99")],
        )
        self.assertTrue(row["live"])
        self.assertEqual(row["reason"], "line")
        self.assertEqual(row["fills"], [{
            "quantity": "1", "price": "93", "reason": "line", "day": "2026-11-13",
        }])

    def test_a_gap_through_the_line_exits_at_the_open(self) -> None:
        row = self.mod.replay_structural(
            entry="100",
            bars=[self._bar("2026-11-13", "90", "92", "88", "91")],
        )
        self.assertEqual(row["fills"][0]["price"], "90")
        self.assertEqual(row["reason"], "gap_line")

    def test_ratchet_moves_the_next_session_and_not_the_bar_that_made_the_high(self) -> None:
        # +9% high raises the line to cost for the following session.
        # The same bar's low, still above the original 93 line, is not an exit.
        first = self._bar("2026-11-13", "100", "109", "94", "108")
        second = self._bar("2026-11-14", "101", "102", "100", "101")
        structural = self.mod.replay_structural(entry="100", bars=[first, second], hold_sessions=2)
        self.assertEqual(structural["reason"], "time_stop")
        shadow = self.mod.replay_ratchet(entry="100", bars=[first, second], hold_sessions=5)
        self.assertFalse(shadow["live"])
        self.assertEqual(shadow["mode"], "shadow")
        self.assertEqual(shadow["reason"], "line")
        self.assertEqual(shadow["fills"][0]["price"], "100")
        self.assertEqual(shadow["fills"][0]["day"], "2026-11-14")

    def test_twelve_percent_trails_at_93_percent_of_the_high(self) -> None:
        first = self._bar("2026-11-13", "100", "113", "94", "112")
        second = self._bar("2026-11-14", "112", "112", "105", "106")
        row = self.mod.replay_ratchet(entry="100", bars=[first, second], hold_sessions=5)
        # 113 * 0.93 = 105.09. The second bar's low is 105, so the trail fills.
        self.assertEqual(row["fills"][0]["price"], "105.09")
        self.assertEqual(row["reason"], "line")

    def test_twenty_percent_sells_half_and_a_same_bar_breach_does_not(self) -> None:
        runner = self._bar("2026-11-13", "100", "121", "94", "120")
        later = self._bar("2026-11-14", "120", "121", "113", "118")
        row = self.mod.replay_ratchet(entry="100", bars=[runner, later], hold_sessions=2)
        reasons = [fill["reason"] for fill in row["fills"]]
        self.assertEqual(reasons[0], "half_at_20")
        self.assertEqual(row["fills"][0]["price"], "120")
        self.assertEqual(row["fills"][0]["quantity"], "0.5")
        self.assertIn(reasons[-1], {"time_stop", "line"})
        breach = self.mod.replay_ratchet(
            entry="100",
            bars=[self._bar("2026-11-13", "100", "130", "92", "129")],
        )
        self.assertEqual(breach["reason"], "line")
        self.assertEqual([fill["reason"] for fill in breach["fills"]], ["line"])

    def test_a_filled_in_bar_is_not_a_print(self) -> None:
        row = self.mod.replay_structural(
            entry="100",
            bars=[
                self._bar("2026-11-13", "50", "50", "50", "50", interpolated=True),
                self._bar("2026-11-14", "100", "101", "99", "100"),
            ],
            hold_sessions=1,
        )
        self.assertEqual(row["reason"], "time_stop")
        self.assertEqual(row["fills"][0]["day"], "2026-11-14")
        self.assertNotEqual(row["fills"][0]["price"], "50")


class SizeMirror(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.mod = load("size_mirror.py")

    def size(self, **kwargs):
        base = dict(
            requested="1000",
            max_stake="1000",
            cash="1000",
            buying_power="5000",
            headroom="100000",
            entry="100",
            invalidation="93",
            book_age_minutes=10,
            thesis_status="hardening",
            gate_score=80,
            results_confidence=80,
            thesis_id="earnings_gap_structure",
        )
        base.update(kwargs)
        return self.mod.size_equity(**base)

    def test_a_wider_expected_move_shrinks_the_notional(self) -> None:
        wide = self.size(expected_move="0.094")
        self.assertTrue(wide["entry_allowed"])
        self.assertEqual(wide["risk_distance"], "expected_move")
        self.assertEqual(wide["sized_notional"], Decimal("744.680851"))
        self.assertIn("9.4%", wide["size_note"])
        narrow = self.size(expected_move="0.04")
        self.assertEqual(narrow["risk_distance"], "line")
        self.assertEqual(narrow["sized_notional"], Decimal("1000"))

    def test_under_a_dollar_after_the_shrink_is_below_minimum(self) -> None:
        tiny = self.size(requested="2", expected_move="0.50")
        self.assertFalse(tiny["entry_allowed"])
        self.assertEqual(tiny["entry_blocked_reason"], "below_minimum")
        self.assertEqual(tiny["sized_notional"], Decimal("0"))
        # The pre-shrink size is already under $1, so the minimum does not apply.
        both = self.size(requested="0.5", expected_move="0.50")
        self.assertTrue(both["entry_allowed"])
        self.assertEqual(both["sized_notional"], Decimal("0.07"))

    def test_buying_power_above_cash_does_not_add_margin(self) -> None:
        capped = self.size(cash="400", buying_power="10000")
        self.assertEqual(capped["spendable_cash"], Decimal("400"))
        self.assertEqual(capped["sized_notional"], Decimal("400"))
        tighter = self.size(cash="500", buying_power="100")
        self.assertEqual(tighter["sized_notional"], Decimal("100"))

    def test_gate_order_and_a_line_that_is_not_below_entry(self) -> None:
        stale = self.size(book_age_minutes=361, headroom="0")
        self.assertEqual(stale["entry_blocked_reason"], "stale_book")
        missing = self.size(invalidation=None)
        self.assertEqual(missing["entry_blocked_reason"], "missing_invalidation")
        self.assertEqual(missing["sized_notional"], Decimal("0"))
        above = self.size(invalidation="110")
        self.assertEqual(above["risk_distance"], None)
        self.assertEqual(above["sized_notional"], Decimal("1000"))
        blocked = self.mod.size_equity(
            requested="1000", cash="1000", entry="100", invalidation="93", symbol="PLTR",
        )
        self.assertEqual(blocked["entry_blocked_reason"], "compliance_block")
        self.assertEqual(blocked["sized_notional"], Decimal("0"))


if __name__ == "__main__":
    unittest.main()
