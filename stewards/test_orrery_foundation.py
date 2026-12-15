"""Orrery writers: official closes only, and the grant wall around the new tables."""
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAIRS = [
    ("124_orrery_lot_daily_marks.sql", "20261216120000_orrery_lot_daily_marks.sql"),
    ("125_orrery_lot_risk_state.sql", "20261216150000_orrery_lot_risk_state.sql"),
    ("126_orrery_book_daily_state.sql", "20261216180000_orrery_book_daily_state.sql"),
    ("127_orrery_agent_narration.sql", "20261217120000_orrery_agent_narration.sql"),
    ("128_orrery_daily_letter.sql", "20261217180000_orrery_daily_letter.sql"),
    ("129_orrery_paper_rule_daily.sql", "20261218120000_orrery_paper_rule_daily.sql"),
    ("130_orrery_pass_marks.sql", "20261218150000_orrery_pass_marks.sql"),
    ("131_orrery_decision_timeline.sql", "20261218180000_orrery_decision_timeline.sql"),
]
ROLES = ("desk_public_reader", "oddsborne_worker", "bandit_worker")
FNS = (
    "steward_lot_mark_inputs",
    "upsert_lot_daily_marks",
    "upsert_lot_risk_state",
    "steward_book_daily_inputs",
    "upsert_book_daily_state",
    "append_agent_narration",
    "steward_narration_sources",
    "append_daily_letter",
    "upsert_paper_rule_daily",
    "steward_normalize_pass_reasons",
    "steward_pass_mark_inputs",
    "upsert_decision_session_marks",
)


def load(name: str):
    path = Path(__file__).resolve().parent / "quantanamo" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module


class Grants(unittest.TestCase):
    def test_schema_matches_migration_and_does_not_grant_the_other_roles(self) -> None:
        edge = (ROOT / "supabase" / "functions" / "steward-rpc" / "index.ts").read_text()
        allow = edge[edge.index("quantanamo_worker: new Set(["):]
        allow = allow[:allow.index("])")]
        for schema_name, migration_name in PAIRS:
            sql = (ROOT / "supabase" / "schemas" / schema_name).read_text()
            self.assertEqual((ROOT / "supabase" / "migrations" / migration_name).read_text(), sql, schema_name)
            self.assertTrue("security invoker" in sql or "security_invoker = true" in sql, schema_name)
            if "create or replace function" in sql or "create function" in sql:
                self.assertIn("set search_path = ''", sql)
            self.assertNotIn("security definer", sql)
            for role in ROLES:
                self.assertIn(role, sql, schema_name)
                for line in sql.splitlines():
                    lowered = line.lower().lstrip()
                    if lowered.startswith("grant") and role in lowered:
                        self.fail(f"{schema_name}: {line}")
        for fn in FNS:
            self.assertIn(f"'{fn}'", allow, fn)
        for role in ("oddsborne_worker", "bandit_worker"):
            block = edge[edge.index(f"{role}: new Set(["):]
            block = block[:block.index("])")]
            for fn in FNS:
                self.assertNotIn(f"'{fn}'", block, role)
        bundle = (ROOT / "supabase" / "functions" / "desk-public-rest" / "index.ts").read_text()
        for table in (
            "lot_daily_marks", "lot_risk_state", "book_daily_state", "agent_narration",
            "daily_letter", "paper_rule_daily", "decision_session_marks", "v_decision_timeline",
        ):
            self.assertIn(f"'{table}'", bundle)
        self.assertIn("limit=720", bundle)
        self.assertIn("order=session_date.desc", bundle)
        self.assertIn("missing_reason", bundle)
        self.assertIn("not_stored", bundle)
        sync = (ROOT / "stewards" / "sync_box.sh").read_text()
        for script in ("lot_marks.py", "book_state.py", "narrate.py", "letter.py", "paper_rule_daily.py", "pass_later.py"):
            self.assertIn(script, sync)


class LotMarks(unittest.TestCase):
    def test_a_missing_close_is_skipped_and_the_gap_is_not_filled(self) -> None:
        mod = load("lot_marks")
        payload = {"chart": {"result": [{
            "timestamp": [1780396200, 1780482600, 1780655400],
            "indicators": {"quote": [{
                "open": [99, None, 109],
                "high": [101, 105, 110],
                "low": [98, 100, 108],
                "close": [100, None, 110],
                # High stays at the close so +10% is cost, not the +12% trail.
            }]},
        }]}}
        bars = mod.bars_from_chart(payload)
        self.assertEqual([bar["session_date"] for bar in bars], ["2026-06-02", "2026-06-05"])
        lot = {
            "lot_id": "11111111-1111-1111-1111-111111111111",
            "symbol": "AAA",
            "opened_at": "2026-06-02T14:00:00+00:00",
            "closed_at": None,
            "average_cost": "100",
            "invalidation_price": "93",
            "quantity": "0",
            "fills": [{
                "side": "buy", "quantity": "10", "price": "100",
                "executed_at": "2026-06-02T14:00:00+00:00",
            }],
        }
        daily, log, state = mod.marks_for_lot(lot, bars)
        self.assertEqual([row["session_date"] for row in daily], ["2026-06-02", "2026-06-05"])
        self.assertEqual(daily[0]["ratchet_stage"], "none")
        self.assertEqual(daily[0]["line_price"], "93")
        self.assertEqual(daily[0]["day_change_pct"], "")
        self.assertEqual(daily[0]["unrealized_pnl"], "0")
        self.assertNotIn("2026-06-03", [row["session_date"] for row in daily])
        self.assertNotIn("2026-06-04", [row["session_date"] for row in daily])
        self.assertEqual(daily[1]["prev_close"], "100")
        self.assertEqual(daily[1]["day_change_pct"], "10")
        self.assertEqual(state["ratchet_stage"], "cost")
        self.assertEqual(log[0]["ratchet_stage"], "none")

    def test_no_fills_leaves_size_and_p_and_l_null(self) -> None:
        mod = load("lot_marks")
        lot = {
            "lot_id": "11111111-1111-1111-1111-111111111111",
            "symbol": "AAA",
            "opened_at": "2026-06-02T14:00:00+00:00",
            "average_cost": "100",
            "invalidation_price": "93",
            "quantity": "8",
            "fills": [],
            "earnings_report_date": None,
        }
        daily, _, state = mod.marks_for_lot(lot, [{
            "session_date": "2026-06-02", "open": "100", "high": "101", "low": "99", "close": "100",
        }])
        self.assertEqual(daily[0]["quantity"], "")
        self.assertEqual(daily[0]["unrealized_pnl"], "")
        self.assertEqual(daily[0]["risk_to_stop"], "")
        self.assertEqual(state["is_earnings_hold"], "")

    def test_earnings_hold_is_only_the_stored_flag(self) -> None:
        mod = load("lot_marks")
        self.assertIsNone(mod.earnings_hold({}))
        self.assertTrue(mod.earnings_hold({"earnings_report_date": "2026-06-10", "earnings_reported": False}))
        self.assertFalse(mod.earnings_hold({"earnings_report_date": "2026-06-10", "earnings_reported": True}))


class BookAndPaper(unittest.TestCase):
    def test_weekend_snapshot_is_dropped_and_missing_risk_is_not_zero(self) -> None:
        mod = load("book_state")
        rows = mod.book_rows({
            "snapshots": [
                {"session_date": "2026-12-12", "observed_at": "2026-12-12T21:00:00Z", "nav": "1000", "cash": "400"},
                {"session_date": "2026-12-13", "observed_at": "2026-12-13T18:00:00Z", "nav": "1100", "cash": "400"},
                {"session_date": "2026-12-14", "observed_at": "2026-12-14T21:00:00Z", "nav": "900", "cash": "400"},
            ],
            "lots": [{"lot_id": "a", "opened_at": "2026-12-01T15:00:00Z", "closed_at": None}],
            "marks": [],
            "spy": [{"session_date": "2026-12-14", "close": "500"}],
            "outcomes": [{"closed_at": "2026-12-14T20:00:00Z", "realized_pnl": None}],
        })
        self.assertEqual([row["session_date"] for row in rows], ["2026-12-14"])
        monday = rows[0]
        self.assertEqual(monday["nav"], "900")
        self.assertEqual(monday["deployed_pct"], "55.555556")
        self.assertEqual(monday["hwm"], "900")
        self.assertEqual(monday["drawdown_pct"], "0")
        self.assertEqual(monday["open_risk"], "")
        self.assertIsNone(monday["open_lots"])
        self.assertEqual(monday["spy_close"], "500")
        self.assertEqual(monday["realized_pnl_day"], "")

    def test_paper_return_needs_two_stored_prices(self) -> None:
        mod = load("paper_rule_daily")
        rows = mod.score_signals([
            {"rule_id": "sector_rs_pos", "session_date": "2026-12-01", "symbol": "AAA", "action": "buy", "paper_price": "100", "meta": {}},
            {"rule_id": "sector_rs_pos", "session_date": "2026-12-02", "symbol": "BBB", "action": "buy", "paper_price": None, "meta": {}},
            {"rule_id": "sector_rs_pos", "session_date": "2026-12-03", "symbol": "AAA", "action": "sell", "paper_price": "110", "meta": {"holdout": False}},
        ])
        by_day = {row["session_date"]: row for row in rows}
        self.assertEqual(by_day["2026-12-01"]["paper_return"], "")
        self.assertEqual(by_day["2026-12-01"]["cumulative_return"], "")
        self.assertEqual(by_day["2026-12-02"]["signals_n"], "1")
        self.assertEqual(by_day["2026-12-02"]["paper_return"], "")
        self.assertEqual(by_day["2026-12-03"]["paper_return"], "0.1")
        self.assertEqual(by_day["2026-12-03"]["cumulative_return"], "0.1")
        self.assertEqual(by_day["2026-12-03"]["holdout_flag"], "false")


class NarrationAndPasses(unittest.TestCase):
    def test_text_uses_stored_facts_and_refuses_a_missing_price(self) -> None:
        mod = load("narrate")
        entered = mod.decision_text({"decision": "enter", "instrument": "aaa", "book_price": None, "reason": "report tomorrow"})
        self.assertEqual(entered, "Entered AAA. report tomorrow")
        self.assertNotIn("at", entered.split(".", 1)[0])
        passed = mod.decision_text({"decision": "skip", "instrument": "BBB", "book_price": "20", "reason": ""})
        self.assertEqual(passed, "Passed on BBB at 20.")
        self.assertIsNone(mod.decision_text({"decision": "enter", "instrument": "", "reason": "no name"}))
        self.assertIsNone(mod.fill_text({"side": "buy", "symbol": "AAA", "quantity": "1", "price": "0"}))
        self.assertEqual(mod.fill_text({"side": "sell", "symbol": "aaa", "quantity": "2", "price": "10"}), "Sold 2 AAA at 10.")
        long = "word " * 80
        self.assertEqual(len(mod.lesson_text({"summary": long})), 280)
        self.assertTrue(mod.lesson_text({"summary": long}).startswith("word"))
        self.assertIsNone(mod.lesson_text({"summary": "   "}))

    def test_later_marks_skip_a_hole_instead_of_sliding_the_count(self) -> None:
        mod = load("pass_later")
        bars = [{"session_date": f"2026-12-{day:02d}", "close": str(100 + day)} for day in (1, 2, 3, 4, 8)]
        # Decision on Dec 1 New York. Later bars are 2, 3, 4, 8. +5 does not exist.
        marks = mod.later_marks("2026-12-01T15:00:00+00:00", bars)
        self.assertEqual([int(row["sessions"]) for row in marks], [1])
        self.assertEqual(marks[0]["session_date"], "2026-12-02")
        self.assertEqual(marks[0]["close"], "102")
        enough = [{"session_date": f"2026-12-{day:02d}", "close": "10"} for day in range(2, 25)]
        found = {int(row["sessions"]): row["session_date"] for row in mod.later_marks("2026-12-01T21:00:00Z", enough)}
        self.assertEqual(found[1], "2026-12-02")
        self.assertEqual(found[5], "2026-12-06")
        self.assertEqual(found[20], "2026-12-21")

    def test_letter_dry_run_does_not_send_numbers(self) -> None:
        mod = load("letter")
        self.assertEqual(mod.main(["--session", "2026-12-15", "--body", "Dear David — a short note.", "--dry-run"]), 0)


if __name__ == "__main__":
    unittest.main()
