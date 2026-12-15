"""QUANTANAMO line watch: the regular-session low since the last poll, not only the last trade.

MRVL on 2026-12-04 printed 147.83 between 10:10 and 10:20 ET, under its 148.43 line, and
the next quote was back above the line. The lot was sold later at 150.88.
"""
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
LINE = "148.43"
# 10:10 and 10:20 America/New_York on 2026-12-04 (EST, UTC-5).
SINCE = "2026-12-04T15:10:00Z"
NOW = "2026-12-04T15:20:00Z"


def load():
    path = HERE / "quantanamo" / "line_watch.py"
    spec = importlib.util.spec_from_file_location("line_watch", path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def minute(at: str, low: str) -> dict:
    return {"symbol": "MRVL", "begins_at": at, "low": low, "volume": 1000, "interval": "minute"}


def trade(price: str, at: str) -> dict:
    return {"price": price, "at": at}


class LineWatch(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.mod = load()

    def judge(self, **kwargs):
        kwargs.setdefault("line", LINE)
        kwargs.setdefault("since", SINCE)
        kwargs.setdefault("now", NOW)
        kwargs.setdefault("symbol", "MRVL")
        return self.mod.judge_line(**kwargs)

    def test_dip_between_polls_that_recovered_triggers(self) -> None:
        # The 10:12 ET minute bar traded 147.83. By 10:19 the last trade was 150.88.
        dipped = minute("2026-12-04T15:12:00Z", "147.83")
        recovered = minute("2026-12-04T15:18:00Z", "150.20")
        last = trade("150.88", "2026-12-04T15:19:00Z")
        row = self.judge(bars=[dipped, recovered], last_trade=last)
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["price_source"], "minute_bar")
        self.assertEqual(row["trigger_low"], "147.83")
        self.assertEqual(row["trigger_at"], "2026-12-04T15:12:00Z")
        self.assertEqual(row["trigger_bar"]["low"], "147.83")
        self.assertEqual(row["trigger_bar"]["begins_at"], "2026-12-04T15:12:00Z")
        self.assertEqual(row["trigger_bar"]["interval"], "minute")
        self.assertEqual(row["trigger_bar"]["symbol"], "MRVL")
        self.assertIsNone(row["log"])

        notes = self.mod.poll_notes(
            [{"id": "lot-mrvl", "symbol": "MRVL", "invalidation_price": LINE}],
            bars={"MRVL": [dipped, recovered]},
            last_trades={"MRVL": last},
            last_poll_at=SINCE,
            now=NOW,
        )
        self.assertEqual(notes["outcome"], "passed")
        self.assertEqual(notes["triggers"][0]["trigger_bar"]["low"], "147.83")
        self.assertEqual(notes["triggers"][0]["trigger_bar"]["begins_at"], "2026-12-04T15:12:00Z")
        self.assertEqual(notes["triggers"][0]["trigger_at"], "2026-12-04T15:12:00Z")
        self.assertEqual(notes["triggers"][0]["lot_id"], "lot-mrvl")
        self.assertIn("147.83", notes["summary"])
        self.assertIn("2026-12-04T15:12:00Z", notes["summary"])

        # The same dip, printed before this lot was opened, is not this lot's exit.
        opened_later = self.judge(
            bars=[dipped, recovered], last_trade=last, opened_at="2026-12-04T15:16:00Z",
        )
        self.assertEqual(opened_later["decision"], "hold")
        self.assertIsNone(opened_later["trigger_bar"])

    def test_five_minute_bar_low_that_recovers_still_triggers(self) -> None:
        # The 10:10 ET 5-minute bar traded 147.83. The next 5-minute bar was back above the line.
        dipped = {
            "symbol": "MRVL", "begins_at": "2026-12-04T15:10:00Z", "low": "147.83",
            "volume": 1000, "interval": "5minute",
        }
        recovered = {
            "symbol": "MRVL", "begins_at": "2026-12-04T15:15:00Z", "low": "150.20",
            "volume": 1000, "interval": "5minute",
        }
        row = self.judge(
            bars=[dipped, recovered],
            last_trade=trade("150.88", "2026-12-04T15:19:00Z"),
            since="2026-12-04T15:09:00Z",
        )
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["price_source"], "minute_bar")
        self.assertEqual(row["trigger_low"], "147.83")
        self.assertEqual(row["trigger_bar"]["interval"], "5minute")
        self.assertEqual(row["trigger_at"], "2026-12-04T15:10:00Z")

    def test_last_trade_below_the_line_triggers(self) -> None:
        row = self.judge(
            bars=[minute("2026-12-04T15:12:00Z", "149.50")],
            last_trade=trade("148.00", "2026-12-04T15:19:00Z"),
        )
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["price_source"], "last_trade")
        self.assertEqual(row["trigger_low"], "148")
        self.assertEqual(row["trigger_at"], "2026-12-04T15:19:00Z")
        self.assertIsNone(row["trigger_bar"])
        self.assertEqual(row["trigger_trade"]["price"], "148")
        self.assertIsNone(row["log"])

    def test_low_exactly_at_the_line_triggers(self) -> None:
        row = self.judge(
            bars=[minute("2026-12-04T15:14:00Z", "148.43")],
            last_trade=trade("150.00", "2026-12-04T15:19:00Z"),
        )
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["trigger_low"], "148.43")
        self.assertEqual(row["trigger_bar"]["low"], "148.43")
        self.assertEqual(row["trigger_at"], "2026-12-04T15:14:00Z")

        above = self.judge(
            bars=[minute("2026-12-04T15:14:00Z", "148.44")],
            last_trade=trade("150.00", "2026-12-04T15:19:00Z"),
        )
        self.assertEqual(above["decision"], "hold")
        self.assertIsNone(above["trigger_bar"])

    def test_after_hours_print_below_the_line_does_not_trigger(self) -> None:
        # 16:00 and 16:30 ET. The new print is 140, under the line, and it is after the close.
        since = "2026-12-04T21:00:00Z"
        now = "2026-12-04T21:30:00Z"
        row = self.judge(
            bars=[minute("2026-12-04T21:10:00Z", "140.00")],
            last_trade=trade("140.00", "2026-12-04T21:15:00Z"),
            since=since,
            now=now,
        )
        self.assertEqual(row["decision"], "hold")
        self.assertIsNone(row["trigger_bar"])
        self.assertIsNone(row["trigger_at"])
        self.assertTrue(row["review_at_open"])
        self.assertIn("regular session", row["log"])

        quote_only = self.judge(
            bars=None,
            last_trade=trade("140.00", "2026-12-04T21:15:00Z"),
            since=since,
            now=now,
        )
        self.assertEqual(quote_only["decision"], "hold")
        self.assertNotEqual(quote_only["price_source"], "last_trade")
        self.assertIsNone(quote_only["trigger_at"])

    def test_no_bar_data_falls_back_to_last_trade_and_logs_it(self) -> None:
        under = self.judge(bars=None, last_trade=trade("147.00", "2026-12-04T15:16:00Z"))
        self.assertEqual(under["decision"], "line_exit")
        self.assertEqual(under["price_source"], "last_trade")
        self.assertEqual(under["trigger_at"], "2026-12-04T15:16:00Z")
        self.assertIsNone(under["trigger_bar"])
        self.assertEqual(under["log"], self.mod.FALLBACK_LOG)

        above = self.judge(bars=None, last_trade=trade("150.88", "2026-12-04T15:19:00Z"))
        self.assertEqual(above["decision"], "hold")
        self.assertEqual(above["price_source"], "last_trade")
        self.assertEqual(above["log"], self.mod.FALLBACK_LOG)

        notes = self.mod.poll_notes(
            [{"id": "lot-mrvl", "symbol": "MRVL", "invalidation_price": LINE}],
            bars={"MRVL": None},
            last_trades={"MRVL": trade("147.00", "2026-12-04T15:16:00Z")},
            last_poll_at=SINCE,
            now=NOW,
        )
        self.assertEqual(notes["outcome"], "passed")
        self.assertEqual(notes["learnings"], [f"MRVL: {self.mod.FALLBACK_LOG}"])
        self.assertEqual(notes["triggers"][0]["price_source"], "last_trade")
        self.assertIsNone(notes["triggers"][0]["trigger_bar"])

    def test_session_low_since_the_previous_check_triggers(self) -> None:
        # No minute bars. The day's low since the 10:10 check printed 147.83 at 10:12.
        row = self.judge(
            bars=None,
            session_low={"low": "147.83", "at": "2026-12-04T15:12:00Z"},
            last_trade=trade("150.88", "2026-12-04T15:19:00Z"),
        )
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["price_source"], "session_low")
        self.assertEqual(row["trigger_at"], "2026-12-04T15:12:00Z")
        self.assertEqual(row["trigger_bar"]["low"], "147.83")
        self.assertEqual(row["trigger_bar"]["interval"], "session_low")
        self.assertEqual(row["trigger_bar"]["begins_at"], "2026-12-04T15:12:00Z")

    def test_day_bar_counts_when_the_previous_check_was_before_the_open(self) -> None:
        row = self.judge(
            bars=[{"symbol": "MRVL", "interval": "day", "time": "2026-12-04", "low": "147.83", "volume": 50}],
            last_trade=trade("150.88", "2026-12-04T15:19:00Z"),
            since="2026-12-04T14:00:00Z",
        )
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["price_source"], "day_bar")
        self.assertEqual(row["trigger_bar"]["interval"], "day")
        self.assertEqual(row["trigger_bar"]["bar_time"], "2026-12-04")
        self.assertEqual(row["trigger_at"], "2026-12-04T14:30:00Z")

        # A mid-session poll cannot tell when that day's low printed, so it uses the last trade.
        later = self.judge(
            bars=[{"symbol": "MRVL", "interval": "day", "time": "2026-12-04", "low": "147.83", "volume": 50}],
            last_trade=trade("150.88", "2026-12-04T15:19:00Z"),
        )
        self.assertEqual(later["decision"], "hold")
        self.assertEqual(later["price_source"], "last_trade")
        self.assertEqual(later["log"], self.mod.FALLBACK_LOG)

    def test_open_minute_bar_from_before_the_poll_still_counts(self) -> None:
        # The 10:10 bar was still open at a 10:10:30 poll. Its low is in this window.
        row = self.judge(
            bars=[minute("2026-12-04T15:10:00Z", "147.83")],
            last_trade=trade("150.88", "2026-12-04T15:19:00Z"),
            since="2026-12-04T15:10:30Z",
        )
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["trigger_bar"]["begins_at"], "2026-12-04T15:10:00Z")

    def test_interpolated_and_zero_volume_bars_are_not_prints(self) -> None:
        payload = {"results": [{"symbol": "MRVL", "historicals": [
            {"begins_at": "2026-12-04T15:12:00Z", "low_price": "147.83", "volume": 12, "interpolated": False},
            {"begins_at": "2026-12-04T15:13:00Z", "low_price": "100.00", "volume": 0},
            {"begins_at": "2026-12-04T15:14:00Z", "low_price": "90.00", "volume": 12, "interpolated": True},
            {"begins_at": "2026-12-04T15:11:00Z", "low_price": "80.00", "volume": 12, "symbol": "OTHER"},
        ]}]}
        row = self.judge(bars=payload, last_trade=trade("150.88", "2026-12-04T15:19:00Z"))
        self.assertEqual(row["decision"], "line_exit")
        self.assertEqual(row["trigger_low"], "147.83")
        self.assertEqual(row["trigger_at"], "2026-12-04T15:12:00Z")

        fake_only = self.judge(
            bars=[
                {"begins_at": "2026-12-04T15:12:00Z", "low": "100", "volume": 0, "interval": "minute"},
                {"begins_at": "2026-12-04T15:13:00Z", "low": "90", "volume": 10, "interpolated": True, "interval": "minute"},
            ],
            last_trade=trade("150.88", "2026-12-04T15:19:00Z"),
        )
        self.assertEqual(fake_only["decision"], "hold")
        self.assertEqual(fake_only["log"], self.mod.FALLBACK_LOG)

    def test_watch_does_not_place_orders_or_grant_other_roles(self) -> None:
        text = (HERE / "quantanamo" / "line_watch.py").read_text()
        self.assertNotIn("place_equity_order", text)
        self.assertNotIn("desk_public_reader", text)
        self.assertNotIn("oddsborne_worker", text)
        self.assertNotIn("bandit_worker", text)
