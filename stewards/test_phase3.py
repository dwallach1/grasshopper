"""Phase 3: the live bundle, a train-only search, and a paper tracker that cannot look ahead."""
from __future__ import annotations

import importlib.util
import json
import re
import tempfile
import unittest
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def load(rel: str, name: str):
    path = HERE / rel
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def earnings(**overrides) -> dict:
    row = {
        "symbol": "FIXT",
        "beat6": True,
        "runup": 0.01,
        "yoy": 0.2,
        "pre_day": "2024-06-03",
        "pre_close": 100.0,
        "reaction_day": "2024-06-04",
        "reaction_open": 98.0,
        "reaction_close": 99.0,
        "accepted": "2024-06-03T21:00:00+00:00",
        "path": [
            {"day": "2024-06-03", "open": 100, "high": 101, "low": 99, "close": 100},
            {"day": "2024-06-04", "open": 98, "high": 99, "low": 90, "close": 97},
        ],
    }
    row.update(overrides)
    return row


class LiveBundle(unittest.TestCase):
    def test_skips_and_the_red_open(self) -> None:
        mod = load("quantanamo/research/phase3.py", "qnt_phase3")
        red = mod.live_exit(earnings())
        self.assertIsNotNone(red)
        assert red is not None
        self.assertEqual(red[1], "red_open")
        self.assertEqual(red[2], "2024-06-04")
        self.assertIsNone(mod.live_exit(earnings(runup=None)))
        self.assertIsNone(mod.live_exit(earnings(runup=0.05)))
        self.assertIsNone(mod.live_exit(earnings(beat6=False)))
        self.assertIsNone(mod.live_exit(earnings(symbol="PLTR")))
        held = mod.live_exit(earnings(yoy=-0.1, reaction_open=101))
        self.assertIsNotNone(held)
        assert held is not None
        self.assertEqual(held[1], "line")

    def test_search_reads_train_only(self) -> None:
        text = (HERE / "quantanamo" / "research" / "phase3.py").read_text()
        body = text[text.index("def run_search"): text.index("def main")]
        self.assertIn("events_train.parquet", body)
        self.assertNotIn("events_holdout", body)
        locked = json.loads((HERE / "quantanamo" / "research" / "phase3_nominees.json").read_text())
        self.assertFalse(locked["holdout_used"])
        self.assertEqual([row["id"] for row in locked["rules"]], [
            "rev_trend_drift", "eps_trend_drift", "sector_rs_pos",
        ])
        flags = load("quantanamo/rule_flags.py", "qnt_flags_phase3")
        self.assertEqual(flags.DEFAULT_RANK, "live")
        self.assertEqual(flags.DEFAULT_EXIT, "structural")


class PaperTracker(unittest.TestCase):
    def nominees(self) -> dict:
        return json.loads((HERE / "quantanamo" / "research" / "phase3_nominees.json").read_text())

    def test_refuses_the_spent_window_and_pltr_and_a_future_bar(self) -> None:
        mod = load("quantanamo/forward_track.py", "qnt_forward")
        nominees = self.nominees()
        with self.assertRaises(RuntimeError):
            mod.decide(date(2026, 12, 15), [], nominees, [])
        with self.assertRaises(RuntimeError):
            mod.decide(date(2026, 12, 16), [{"symbol": "PLTR"}], nominees, [])
        future = earnings(pre_day="2026-12-16", reaction_day="2026-12-17", sector_rs=0.2)
        future["path"].append({"day": "2026-12-18", "open": 1, "high": 1, "low": 1, "close": 1})
        with self.assertRaises(RuntimeError):
            mod.decide(date(2026, 12, 16), [future], nominees, [])

    def test_missing_close_stays_null_and_a_later_bar_is_not_a_sell(self) -> None:
        mod = load("quantanamo/forward_track.py", "qnt_forward_null")
        nominees = self.nominees()
        event = {
            "symbol": "aapl",
            "pre_day": "2026-12-16",
            "reaction_day": "2026-12-17",
            "pre_close": None,
            "sector_rs": 0.4,
            "accepted": "2026-12-16T21:00:00+00:00",
            "path": [
                {"day": "2026-12-16", "open": 100, "high": 101, "low": 99, "close": None},
            ],
        }
        rows = mod.decide(date(2026, 12, 16), [event], nominees, [])
        buys = [row for row in rows if row["action"] == "buy"]
        self.assertEqual(len(buys), 1)
        self.assertEqual(buys[0]["symbol"], "AAPL")
        self.assertIsNone(buys[0]["paper_price"])
        self.assertEqual(buys[0]["rule_id"], "sector_rs_pos")
        # The line is breached the next session. Recording the entry day must not sell.
        self.assertFalse(any(row["action"] == "sell" for row in rows))
        through_exit = {
            **event,
            "pre_close": 100.0,
            "path": [
                {"day": "2026-12-16", "open": 100, "high": 101, "low": 99, "close": 100},
                {"day": "2026-12-17", "open": 98, "high": 99, "low": 90, "close": 97},
            ],
        }
        journal = [row for row in rows if row["action"] == "buy"]
        journal[0]["paper_price"] = 100.0
        sold = mod.decide(date(2026, 12, 17), [through_exit], nominees, journal)
        sells = [row for row in sold if row["action"] == "sell"]
        self.assertEqual(len(sells), 1)
        self.assertEqual(sells[0]["price_source"], "rule_line")
        self.assertAlmostEqual(sells[0]["paper_price"], 93.0)
        self.assertEqual(sells[0]["note"], "line")

    def test_journal_is_idempotent_and_the_migration_is_closed(self) -> None:
        mod = load("quantanamo/forward_track.py", "qnt_forward_sql")
        with tempfile.TemporaryDirectory() as tmp:
            journal = Path(tmp) / "journal.jsonl"
            first = mod.record(date(2026, 12, 16), [], journal=journal, nominees=self.nominees(), execute=False)
            second = mod.record(date(2026, 12, 16), [], journal=journal, nominees=self.nominees(), execute=False)
        self.assertEqual(first["new"], 3)
        self.assertEqual(second["new"], 0)
        self.assertTrue(all(row["action"] == "flat" for row in first["rows"]))
        self.assertIn("steward_record_paper_signal", first["sql"][0])
        sql = (ROOT / "supabase" / "migrations" / "20261215140000_quantanamo_paper_signals.sql").read_text()
        schema = (ROOT / "supabase" / "schemas" / "122_quantanamo_paper_signals.sql").read_text()
        self.assertEqual(sql, schema)
        self.assertIn("security invoker", sql)
        self.assertIn("set search_path = ''", sql)
        self.assert_worker_can_read_and_insert(sql)
        for role in ("desk_public_reader", "oddsborne_worker", "bandit_worker"):
            self.assertIn(role, sql)
            for line in sql.splitlines():
                lowered = line.lower()
                if role in lowered and "grant" in lowered and "revoke" not in lowered:
                    self.fail(line)
        allow = (ROOT / "supabase" / "functions" / "steward-rpc" / "index.ts").read_text()
        qnt = allow.split("oddsborne_worker", 1)[0]
        self.assertIn("steward_record_paper_signal", qnt)
        self.assertIn("steward_paper_signals", qnt)
        self.assertNotIn("steward_record_paper_signal", allow.split("oddsborne_worker", 1)[1])

    def assert_worker_can_read_and_insert(self, sql: str) -> None:
        """quantanamo_worker does not bypass RLS, and the functions are security invoker."""
        policies = re.findall(r"create policy\b[\s\S]*?;", sql, flags=re.IGNORECASE)
        names = []
        for policy in policies:
            flat = " ".join(policy.split()).lower()
            match = re.search(r"create policy (\w+)", flat)
            self.assertIsNotNone(match)
            assert match is not None
            names.append(match.group(1))
            self.assertNotRegex(flat, r"\bfor (update|delete|all)\b")
            self.assertNotRegex(
                flat,
                r"\bto (public|anon|authenticated|desk_public_reader|oddsborne_worker|bandit_worker|service_role)\b",
            )
        self.assertEqual(sorted(names), ["quantanamo_worker_insert", "quantanamo_worker_select"])
        flat_sql = " ".join(sql.split()).lower()
        self.assertIn(
            "create policy quantanamo_worker_select on public.quantanamo_paper_signals for select to quantanamo_worker using (true)",
            flat_sql,
        )
        self.assertIn(
            "create policy quantanamo_worker_insert on public.quantanamo_paper_signals for insert to quantanamo_worker with check (true)",
            flat_sql,
        )
        self.assertIn(
            "grant usage, select on sequence public.quantanamo_paper_signals_id_seq to quantanamo_worker, service_role",
            flat_sql,
        )


if __name__ == "__main__":
    unittest.main()
