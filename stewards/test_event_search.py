"""The event search refuses the holdout and does not invent a missing bar."""
from __future__ import annotations

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent


def load():
    path = HERE / "quantanamo" / "research" / "search.py"
    spec = importlib.util.spec_from_file_location("qnt_search", path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def event(day: str, symbol: str = "FIXT") -> dict:
    path = [
        {"day": day, "open": 100, "high": 101, "low": 99, "close": 100},
        {"day": "2024-01-03", "open": 90, "high": 95, "low": 89, "close": 94},
    ]
    return {
        "symbol": symbol,
        "pre_day": day,
        "reaction_day": "2024-01-03",
        "accepted": f"{day}T21:00:00+00:00",
        "pre_close": 100,
        "reaction_open": 90,
        "reaction_close": 94,
        "yoy": 0.1,
        "beats": 6,
        "compared": 6,
        "beat6": True,
        "off_52w": 0.2,
        "runup": 0.01,
        "adv_dollar": 50_000_000,
        "spy_20": 0.02,
        "timing": "pm",
        "path": json.dumps(path),
    }


class EventSearch(unittest.TestCase):
    def test_holdout_rows_are_refused_and_a_gap_exits_at_the_open(self) -> None:
        mod = load()
        self.assertEqual(len(mod.VARIANTS), 14)
        row = event("2024-06-03")
        row["path"] = json.loads(row["path"])
        got = mod.trade_return(row, "baseline")
        self.assertIsNotNone(got)
        assert got is not None
        self.assertEqual(got[1], "gap")
        self.assertLess(got[0], 0)
        missing = event("2024-06-03")
        missing["path"] = json.loads(missing["path"])
        missing["path"][1] = None
        self.assertIsNone(mod.trade_return(missing, "baseline"))
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "events.parquet"
            hold = dict(event("2025-07-01"))
            pq.write_table(pa.table({key: [hold[key]] for key in hold}), path)
            with self.assertRaises(RuntimeError):
                mod.load_events(path, holdout=False)

    def test_pltr_is_refused(self) -> None:
        mod = load()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "events.parquet"
            row = event("2024-06-03", "PLTR")
            pq.write_table(pa.table({key: [row[key]] for key in row}), path)
            with self.assertRaises(RuntimeError):
                mod.load_events(path, holdout=False)


if __name__ == "__main__":
    unittest.main()
