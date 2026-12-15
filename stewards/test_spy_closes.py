import importlib.util
import unittest
from pathlib import Path

PATH = Path(__file__).resolve().parent / "quantanamo" / "spy_closes.py"
SCHEMA = Path(__file__).resolve().parents[1] / "supabase" / "schemas" / "123_benchmark_closes.sql"
MIGRATION = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261215180000_benchmark_closes.sql"
EDGE = Path(__file__).resolve().parents[1] / "supabase" / "functions" / "steward-rpc" / "index.ts"


def load():
    spec = importlib.util.spec_from_file_location("spy_closes", PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class SpyCloses(unittest.TestCase):
    def test_null_closes_are_skipped_and_the_session_is_new_york(self) -> None:
        mod = load()
        # 2026-12-08 09:30 America/New_York.
        payload = {"chart": {"result": [{
            "timestamp": [1796740200, 1796740200, 1796826600],
            "indicators": {"quote": [{"close": [100.5, None, 0]}]},
        }]}}
        rows = mod.closes_from_chart(payload)
        self.assertEqual(rows, [{"session_date": "2026-12-08", "close": "100.5"}])

    def test_sql_matches_the_migration_and_does_not_grant_the_public_reader(self) -> None:
        sql = SCHEMA.read_text()
        self.assertEqual(MIGRATION.read_text(), sql)
        self.assertNotIn("grant select on table public.benchmark_closes to desk_public_reader", sql)
        self.assertIn("revoke all on table public.benchmark_closes", sql)
        self.assertIn("desk_public_reader", sql)
        self.assertIn("oddsborne_worker, bandit_worker", sql)
        edge = EDGE.read_text()
        allow = edge[edge.index("quantanamo_worker: new Set(["):]
        allow = allow[:allow.index("])")]
        self.assertIn("'upsert_benchmark_closes'", allow)
        for role in ("oddsborne_worker", "bandit_worker"):
            block = edge[edge.index(f"{role}: new Set(["):]
            block = block[:block.index("])")]
            self.assertNotIn("'upsert_benchmark_closes'", block, role)


if __name__ == "__main__":
    unittest.main()
