"""QUANTANAMO OCO sync: whole-share broker OCOs, fractional tails on line_watch, stops never lowered."""
from __future__ import annotations

import copy
import importlib.util
import json
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "quantanamo" / "oco_sync.py"
RESTRICTED = "".join(chr(c) for c in (0x50, 0x4C, 0x54, 0x52))


def load():
    spec = importlib.util.spec_from_file_location("oco_sync", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def adv(id_, sym, qty, stop, tp, state="confirmed", tif="gtc"):
    return {"id": id_, "contingency_type": "oco", "state": state, "advanced_order_links": [
        {"order_id": id_ + "-tp", "order": {"id": id_ + "-tp", "symbol": sym, "side": "sell", "type": "limit",
                                           "trigger": "immediate", "state": state, "quantity": qty,
                                           "price": tp, "stop_price": None, "time_in_force": tif}},
        {"order_id": id_ + "-sl", "order": {"id": id_ + "-sl", "symbol": sym, "side": "sell", "type": "market",
                                           "trigger": "stop", "state": state, "quantity": qty,
                                           "price": None, "stop_price": stop, "time_in_force": tif}},
    ]}


def pos(sym, qty):
    return {"symbol": sym, "quantity": qty, "shares_available_for_sells": qty, "shares_held_for_sells": "0"}


def base():
    return {
        "account_number": "964587638",
        "position_episodes": [
            {"id": "lot-amgn", "symbol": "AMGN", "invalidation_price": "432.12"},
            {"id": "lot-avgo", "symbol": "AVGO", "invalidation_price": "366.09"},
            {"id": "lot-mrna", "symbol": "MRNA", "invalidation_price": "226.50"},
            {"id": "lot-rblx", "symbol": "RBLX", "invalidation_price": "67.15"},
            {"id": "lot-rklb", "symbol": "RKLB", "invalidation_price": "52.85"},
        ],
        "positions": {"data": {"positions": [
            pos("AMGN", "1.130269"), pos("AVGO", "0.358346"), pos("RKLB", "7.416717"),
            pos("RBLX", "5.934237"), pos("MRNA", "1.731535"),
        ]}},
        "advanced_orders": {"data": {"advanced_orders": []}},
        "equity_orders": {"data": {"orders": []}},
        "quotes": {"AMGN": "475.50", "AVGO": "391.36", "RKLB": "59.955", "RBLX": "71.86", "MRNA": "240.77"},
    }


def by_action(result, action):
    return [a for a in result["actions"] if a["action"] == action]


def lot(result, sym):
    return next(r for r in result["lots"] if r["symbol"] == sym)


class OcoSync(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = load()

    def test_new_lot_gets_whole_share_gtc_regular_oco(self):
        r = self.m.plan(base())
        places = {a["symbol"]: a for a in by_action(r, "place_oco")}
        self.assertEqual(sorted(places), ["AMGN", "MRNA", "RBLX", "RKLB"])
        rk = places["RKLB"]
        self.assertEqual(rk["quantity"], 7)
        p = rk["steps"][-1]["params"]
        self.assertEqual(rk["steps"][-1]["tool"], "place_advanced_order")
        self.assertEqual(rk["steps"][0]["tool"], "review_advanced_order")
        self.assertEqual(p["quantity"], "7")
        self.assertEqual(p["stop_loss_stop_price"], "52.85")
        self.assertEqual(p["time_in_force"], "gtc")
        self.assertEqual(p["market_hours"], "regular_hours")
        self.assertEqual(p["side"], "sell")
        self.assertEqual(p["take_profit_limit_price"], "239.82")
        self.assertEqual(rk["take_profit_kind"], "protective_ceiling")
        self.assertTrue(p["ref_id"].startswith("oco-sync-"))
        self.assertFalse(r["places_orders"])

    def test_ref_id_is_stable_across_runs(self):
        a = self.m.plan(base())
        b = self.m.plan(copy.deepcopy(base()))
        self.assertEqual(json.dumps(a, sort_keys=True, default=str), json.dumps(b, sort_keys=True, default=str))

    def test_in_sync_is_idempotent(self):
        d = base()
        first = self.m.plan(d)
        live = []
        for i, a in enumerate(by_action(first, "place_oco")):
            p = a["steps"][-1]["params"]
            live.append(adv(f"o{i}", a["symbol"], p["quantity"], p["stop_loss_stop_price"], p["take_profit_limit_price"]))
        d["advanced_orders"] = live
        again = self.m.plan(d)
        self.assertEqual(by_action(again, "place_oco"), [])
        self.assertEqual(by_action(again, "replace_oco"), [])
        self.assertEqual(by_action(again, "cancel_orphan"), [])
        self.assertEqual(len(by_action(again, "keep_oco")), 4)
        self.assertTrue(self.m.diff(d)["in_sync"])
        self.assertEqual(self.m.reconcile(d)["calls"], [])

    def test_ceiling_does_not_churn_when_price_moves(self):
        d = base()
        d["advanced_orders"] = [adv("o1", "RKLB", "7", "52.85", "239.82")]
        d["quotes"]["RKLB"] = "70.00"
        r = self.m.plan(d)
        self.assertNotIn("RKLB", [a["symbol"] for a in by_action(r, "replace_oco")])
        self.assertEqual(lot(r, "RKLB")["take_profit"], "239.82")

    def test_ratchet_raise_replaces_cancel_then_place(self):
        d = base()
        d["advanced_orders"] = [adv("o1", "RKLB", "7", "52.85", "239.82")]
        for e in d["position_episodes"]:
            if e["symbol"] == "RKLB":
                e["invalidation_price"] = "55.10"
        r = self.m.plan(d)
        rep = [a for a in by_action(r, "replace_oco") if a["symbol"] == "RKLB"]
        self.assertEqual(len(rep), 1)
        self.assertEqual([s["tool"] for s in rep[0]["steps"]],
                         ["cancel_advanced_order", "review_advanced_order", "place_advanced_order"])
        self.assertEqual(rep[0]["steps"][0]["params"]["order_id"], "o1")
        self.assertEqual(rep[0]["steps"][2]["params"]["stop_loss_stop_price"], "55.10")
        calls = self.m.reconcile(d)["calls"]
        self.assertEqual(calls[0]["tool"], "cancel_advanced_order")

    def test_stop_never_moves_down(self):
        d = base()
        d["advanced_orders"] = [adv("o1", "AMGN", "1", "440.00", "1902.00")]
        r = self.m.plan(d)
        self.assertEqual([a for a in by_action(r, "replace_oco") if a["symbol"] == "AMGN"], [])
        self.assertEqual(lot(r, "AMGN")["stop"], "440.00")
        self.assertTrue(any("never moves down" in n for n in r["notes"]))

    def test_quantity_change_replaces(self):
        d = base()
        d["advanced_orders"] = [adv("o1", "RKLB", "5", "52.85", "239.82")]
        rep = [a for a in by_action(self.m.plan(d), "replace_oco") if a["symbol"] == "RKLB"]
        self.assertEqual(len(rep), 1)
        self.assertIn("quantity 5 -> 7", rep[0]["reason"])

    def test_orphan_after_close_is_cancelled(self):
        d = base()
        d["advanced_orders"] = [adv("o9", "NKE", "3", "30.00", "60.00"), adv("o1", "RKLB", "7", "52.85", "239.82", state="cancelled")]
        r = self.m.plan(d)
        orphans = by_action(r, "cancel_orphan")
        self.assertEqual([o["params"]["order_id"] for o in orphans], ["o9"])
        self.assertIn("RKLB", [a["symbol"] for a in by_action(r, "place_oco")])

    def test_sub_one_share_falls_back_to_line_watch(self):
        d = base()
        r = self.m.plan(d)
        self.assertNotIn("AVGO", [a["symbol"] for a in by_action(r, "place_oco")])
        fb = [a for a in by_action(r, "fallback_to_line_watch") if a["symbol"] == "AVGO"]
        self.assertEqual(fb[0]["quantity"], "0.358346")
        self.assertEqual(lot(r, "AVGO")["coverage"], "line_watch")
        d["advanced_orders"] = [adv("o8", "AVGO", "1", "360.00", "900.00")]
        r = self.m.plan(d)
        self.assertIn("o8", [o["params"]["order_id"] for o in by_action(r, "cancel_orphan")])

    def test_fractional_tail_accounting(self):
        r = self.m.plan(base())
        tails = {a["symbol"]: a["quantity"] for a in by_action(r, "fallback_to_line_watch")}
        self.assertEqual(tails, {"AMGN": "0.130269", "AVGO": "0.358346", "MRNA": "0.731535",
                                 "RBLX": "0.934237", "RKLB": "0.416717"})
        for sym, whole in (("AMGN", 1), ("MRNA", 1), ("RBLX", 5), ("RKLB", 7)):
            row = lot(r, sym)
            self.assertEqual(row["oco_quantity"], whole)
            self.assertEqual(row["coverage"], "oco_whole_shares+line_watch_tail")
        for a in by_action(r, "place_oco"):
            self.assertEqual(a["steps"][-1]["params"]["quantity"], str(int(a["quantity"])))

    def test_whole_share_lot_has_no_tail(self):
        d = base()
        d["positions"]["data"]["positions"][2] = pos("RKLB", "7.000000")
        r = self.m.plan(d)
        self.assertNotIn("RKLB", [a["symbol"] for a in by_action(r, "fallback_to_line_watch")])
        self.assertEqual(lot(r, "RKLB")["coverage"], "oco_whole_shares")

    def test_named_take_profit_is_used(self):
        d = base()
        d["position_episodes"][4]["take_profit_price"] = "75.00"
        rk = [a for a in by_action(self.m.plan(d), "place_oco") if a["symbol"] == "RKLB"][0]
        self.assertEqual(rk["take_profit"], "75.00")
        self.assertEqual(rk["take_profit_kind"], "episode")

    def test_restricted_symbol_excluded_everywhere(self):
        d = base()
        d["position_episodes"].append({"id": "lot-x", "symbol": RESTRICTED, "invalidation_price": "100"})
        d["positions"]["data"]["positions"].append(pos(RESTRICTED, "3.5"))
        d["advanced_orders"] = [adv("ox", RESTRICTED, "3", "90", "300"), adv("oy", "NKE", "1", "30", "60")]
        d["quotes"][RESTRICTED] = "150"
        for fn in (self.m.plan, self.m.diff, self.m.reconcile):
            out = json.dumps(fn(d), default=str).upper()
            self.assertNotIn(RESTRICTED, out)
        self.assertGreaterEqual(self.m.plan(d)["restricted_rows_excluded"], 3)
        proc = subprocess.run([sys.executable, str(SCRIPT), "plan", "-"], input=json.dumps(d),
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertNotIn(RESTRICTED, proc.stdout.upper())

    def test_source_never_spells_restricted_symbol(self):
        self.assertNotIn(RESTRICTED, SCRIPT.read_text().upper())
        self.assertNotIn(RESTRICTED, Path(__file__).read_text().upper())

    def test_cli_rejects_bad_payload(self):
        proc = subprocess.run([sys.executable, str(SCRIPT), "plan", "-"], input="[]",
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2)


if __name__ == "__main__":
    unittest.main()
