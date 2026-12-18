"""Forward paper tracker plumbing: the daily events builder and the idempotent ledger sync."""
from __future__ import annotations

import importlib.util
import json
import tempfile
import unittest
from datetime import date, datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
QNT = HERE / "quantanamo"


def load(rel: str, name: str):
    spec = importlib.util.spec_from_file_location(name, QNT / rel)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def bar(day: str, close: str) -> dict:
    return {
        "begins_at": f"{day}T00:00:00Z", "open_price": close, "close_price": close,
        "high_price": close, "low_price": close, "volume": 1000, "session": "reg",
    }


class BuilderBars(unittest.TestCase):
    def test_robinhood_bars_and_historicals_parse_identically(self):
        mod = load("build_forward_events.py", "qnt_build_bars")
        rows = [bar("2026-12-15", "100.5"), bar("2026-12-16", "101.5")]
        shapes_old = [
            {"data": {"results": [{"symbol": "ACN", "historicals": rows}]}},
            {"results": [{"symbol": "ACN", "historicals": rows}]},
            {"ACN": {"data": {"results": [{"symbol": "ACN", "historicals": rows}]}}},
        ]
        shapes_new = [
            {"data": {"results": [{"symbol": "ACN", "bars": rows}]}},
            {"results": [{"symbol": "ACN", "bars": rows}], "not_found": []},
            {"ACN": {"results": [{"symbol": "ACN", "bars": rows}]}},
        ]
        for old, new in zip(shapes_old, shapes_new):
            a = mod.robinhood_bars(old, "ACN")
            b = mod.robinhood_bars(new, "ACN")
            self.assertEqual(sorted(a), ["2026-12-15", "2026-12-16"])
            self.assertEqual(a, b)
            self.assertEqual(b["2026-12-16"]["close"], 101.5)
        # Another symbol's bars are not borrowed.
        self.assertEqual(mod.robinhood_bars(shapes_new[1], "CTAS"), {})

    def test_interpolated_and_zero_volume_bars_are_skipped(self):
        mod = load("build_forward_events.py", "qnt_build_skip")
        rows = [bar("2026-12-15", "100"), {**bar("2026-12-16", "101"), "interpolated": True},
                {**bar("2026-12-17", "102"), "volume": 0}]
        got = mod.robinhood_bars({"results": [{"symbol": "ACN", "bars": rows}]}, "ACN")
        self.assertEqual(list(got), ["2026-12-15"])


class BuilderEvents(unittest.TestCase):
    def test_timing_sets_pre_and_reaction_days_and_drops_pltr(self):
        mod = load("build_forward_events.py", "qnt_build_events")
        sessions = mod.sessions_between(date(2026, 12, 10), date(2026, 12, 22))
        universe = [{"symbol": s, "sector": "Industrials"} for s in ("ACN", "LEN", "PLTR")]
        tickers = {"ACN": 1, "LEN": 2, "PLTR": 3}

        def doc(rows):
            return {"filings": {"recent": {
                "form": ["8-K"] * len(rows),
                "items": ["2.02,9.01"] * len(rows),
                "filingDate": [r[0] for r in rows],
                "acceptanceDateTime": [r[1] for r in rows],
            }}}

        docs = {
            1: doc([("2026-12-17", "2026-12-17T11:41:25.000Z")]),  # 06:41 ET, am
            2: doc([("2026-12-16", "2026-12-16T21:34:25.000Z"), ("2026-12-16", "2026-12-16T21:40:00.000Z")]),  # pm, duplicate day
            3: doc([("2026-12-16", "2026-12-16T21:00:00.000Z")]),
        }
        events = mod.earnings_events(universe, tickers, docs, sessions, date(2026, 1, 1))
        got = {(e["symbol"], e["pre_day"], e["reaction_day"], e["timing"]) for e in events}
        self.assertEqual(got, {
            ("ACN", "2026-12-16", "2026-12-17", "am"),
            ("LEN", "2026-12-16", "2026-12-17", "pm"),
        })
        self.assertNotIn("PLTR", json.dumps(events))

    def test_point_in_time_percentile_matches_phase3(self):
        mod = load("build_forward_events.py", "qnt_build_pit")
        events = []
        for i in range(40):
            day = date(2026, 6, 1).toordinal() + i * 4
            events.append({"pre_day": date.fromordinal(day).isoformat(), "eps_trend": float(i % 7)})
        events.append({"pre_day": "2026-12-16", "eps_trend": 3.0})
        events.append({"pre_day": "2026-12-16", "eps_trend": None})
        mod.pit_percentile(events, "eps_trend", "_eps_q")
        last = events[40]
        floor = date.fromordinal(date(2026, 12, 16).toordinal() - 252).isoformat()
        past = [e["eps_trend"] for e in events[:40] if e["pre_day"] >= floor]
        self.assertGreaterEqual(len(past), 30)
        self.assertAlmostEqual(last["_eps_q"], sum(1 for v in past if v <= 3.0) / len(past))
        self.assertNotIn("_eps_q", events[41])
        self.assertIsNone(events[0].get("_eps_q"))

    def test_open_buys_are_found_until_sold(self):
        mod = load("build_forward_events.py", "qnt_build_open")
        journal = [
            {"rule_id": "sector_rs_pos", "symbol": "ACN", "action": "buy", "accepted": "a1"},
            {"rule_id": "sector_rs_pos", "symbol": "CTAS", "action": "buy", "meta": {"accepted": "c1"}},
            {"rule_id": "sector_rs_pos", "symbol": "ACN", "action": "sell", "accepted": "a1"},
            {"rule_id": "eps_trend_drift", "symbol": "FLAT", "action": "flat"},
        ]
        self.assertEqual(mod.open_buy_keys(journal), {("CTAS", "c1")})


class FakeLedger:
    def __init__(self, rows=None):
        self.rows = [dict(r) for r in rows or []]
        self.writes = 0

    def read(self, since):
        return [r for r in self.rows if r["session_date"] >= since]

    def write(self, row):
        self.writes += 1
        key = (row["session_date"], row["rule_id"], row["symbol"], row["action"])
        if any((r["session_date"], r["rule_id"], r["symbol"], r["action"]) == key for r in self.rows):
            return {"ok": True, "replayed": True}
        self.rows.append(dict(row))
        return {"ok": True, "replayed": False}


def jrow(day, rule, symbol, action, price=None):
    return {
        "session_date": day, "rule_id": rule, "symbol": symbol, "action": action,
        "paper_price": price, "price_source": "event_close" if price else None,
        "note": "paper buy" if action == "buy" else "no name passed the rule",
        "accepted": None, "meta": {"writer": "forward_track.py", "paper": True},
    }


class LedgerSync(unittest.TestCase):
    def journal(self, path: Path):
        rows = [
            jrow("2026-12-16", "rev_trend_drift", "FLAT", "flat"),
            jrow("2026-12-16", "eps_trend_drift", "FLAT", "flat"),
            jrow("2026-12-16", "sector_rs_pos", "FLAT", "flat"),
            jrow("2026-12-17", "rev_trend_drift", "FLAT", "flat"),
            jrow("2026-12-17", "eps_trend_drift", "FLAT", "flat"),
            jrow("2026-12-17", "sector_rs_pos", "FLAT", "flat"),
            jrow("2026-12-16", "sector_rs_pos", "ACN", "buy", 220.9),
            jrow("2026-12-17", "eps_trend_drift", "GIS", "buy", 30.8),
        ]
        path.write_text("".join(json.dumps(r) + "\n" for r in rows))
        return rows

    def test_sync_is_idempotent_and_never_touches_the_journal(self):
        mod = load("forward_track.py", "qnt_sync")
        with tempfile.TemporaryDirectory() as tmp:
            journal = Path(tmp) / "forward_journal.jsonl"
            self.journal(journal)
            before = journal.read_bytes()
            ledger = FakeLedger()
            dry = mod.sync_ledger(journal, since=None, until=None, execute=False, reader=ledger.read, writer=ledger.write)
            self.assertEqual(ledger.writes, 0)
            self.assertEqual(len(dry["missing"]), 6)
            first = mod.sync_ledger(journal, since=None, until=None, execute=True, reader=ledger.read, writer=ledger.write)
            second = mod.sync_ledger(journal, since=None, until=None, execute=True, reader=ledger.read, writer=ledger.write)
            self.assertEqual(journal.read_bytes(), before)
        self.assertEqual(len(first["wrote"]), 6)
        self.assertEqual(len(second["wrote"]), 0)
        self.assertEqual(second["already_in_ledger"], 6)
        keys = {(r["session_date"], r["rule_id"], r["symbol"], r["action"]) for r in ledger.rows}
        self.assertEqual(len(ledger.rows), 6)
        # The stale flat beside a real buy is not sent.
        self.assertNotIn(("2026-12-16", "sector_rs_pos", "FLAT", "flat"), keys)
        self.assertNotIn(("2026-12-17", "eps_trend_drift", "FLAT", "flat"), keys)
        self.assertIn(("2026-12-16", "sector_rs_pos", "ACN", "buy"), keys)
        self.assertIn(("2026-12-16", "rev_trend_drift", "FLAT", "flat"), keys)

    def test_record_execute_syncs_rows_already_in_the_journal(self):
        mod = load("forward_track.py", "qnt_record_sync")
        nominees = json.loads((QNT / "research" / "phase3_nominees.json").read_text())
        ledger = FakeLedger()
        mod.ledger_reader = ledger.read
        mod.ledger_writer = ledger.write
        with tempfile.TemporaryDirectory() as tmp:
            journal = Path(tmp) / "forward_journal.jsonl"
            # A run without --execute journaled the flats locally only.
            plain = mod.record(date(2026, 12, 16), [], journal=journal, nominees=nominees, execute=False)
            self.assertEqual(plain["new"], 3)
            self.assertEqual(ledger.writes, 0)
            again = mod.record(date(2026, 12, 16), [], journal=journal, nominees=nominees, execute=True)
            self.assertEqual(again["new"], 0)
            self.assertEqual(len(again["ledger"]), 3)
            third = mod.record(date(2026, 12, 16), [], journal=journal, nominees=nominees, execute=True)
            self.assertEqual(third["new"], 0)
            self.assertEqual(len(third["ledger"]), 0)
            self.assertEqual(len(mod.read_journal(journal)), 3)
        self.assertEqual(len(ledger.rows), 3)

    def test_sync_refuses_pltr(self):
        mod = load("forward_track.py", "qnt_sync_pltr")
        with self.assertRaises(RuntimeError):
            mod.sync_rows([jrow("2026-12-16", "sector_rs_pos", "PLTR", "buy", 1.0)], execute=False,
                          reader=lambda since: [], writer=lambda row: None)

    def test_daily_and_sync_commands_exist(self):
        text = (QNT / "forward_track.py").read_text()
        for word in ('"daily"', '"build"', '"sync-ledger"'):
            self.assertIn(word, text)
        sync = (HERE / "sync_box.sh").read_text()
        self.assertIn("quantanamo/build_forward_events.py", sync)


if __name__ == "__main__":
    unittest.main()
