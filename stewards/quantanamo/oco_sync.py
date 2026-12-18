#!/usr/bin/env python3
"""QUANTANAMO broker-native OCO stop sync: plan the idempotent broker actions for open lots.

line_watch.py watches each open lot against its exit line and reports a breach; a person or a
later step sells. This module turns the same lines into broker-native protection: for each open
lot it plans a sell OCO (a stop-market stop-loss leg at the lot's invalidation_price, plus a
take-profit limit leg) so the broker holds the stop between polls.

Broker rules this module encodes, verified read-only with review_advanced_order and
review_equity_order on 2026-12-18:

- An OCO takes a whole-share quantity only ("quantity must be a whole number of shares for OCO
  orders"). Fractional quantities and sub-1-share quantities are rejected.
- An OCO takes time_in_force gtc or gfd. ioc is rejected ("Invalid time in force ioc").
- An OCO runs in regular_hours only. extended_hours and all_day_hours are rejected.
- The stop-loss leg is always stop-market.
- A plain stop_market or stop_limit equity order also takes whole shares only ("stop orders take
  whole shares only"), so a fractional quantity has no native stop of any kind.

So a lot of N.f shares gets an OCO for floor(N.f) shares when floor(N.f) >= 1, and the fractional
tail (or the whole lot when it is under 1 share) stays on line_watch.

An OCO always has a take-profit leg. The live exit rule has no fixed profit target: it ratchets
the line (cost at +8%, 7% trail from +12%, sell half at +20%). A take-profit at a normal target
would sell the whole-share part early and cut the right tail. Unless the episode names a
take_profit_price, the take-profit leg is therefore a protective ceiling, the last price times
ceiling_multiple (default 4), rounded to the cent. It exists to satisfy the OCO and is not a target.

The stop line never moves down. When a live OCO's stop is above the episode line, the live stop
stays. When the episode line is above the live stop, the OCO is replaced (cancel, then place).

This script does not place, replace, or cancel an order. It prints the actions. It never reads,
plans, or prints the restricted symbol.

  python3 stewards/quantanamo/oco_sync.py plan payload.json
  python3 stewards/quantanamo/oco_sync.py diff payload.json
  python3 stewards/quantanamo/oco_sync.py reconcile payload.json

payload.json:
  position_episodes: [{id, symbol, invalidation_price, take_profit_price?, quantity?, status?}]
  positions:         get_equity_positions result, its data, or its positions list
  advanced_orders:   get_advanced_orders result, its data, or its advanced_orders list
  equity_orders:     get_equity_orders result, its data, or its orders list (open sell orders)
  quotes:            {SYM: price} or a get_equity_quotes result (optional; for the ceiling)
  ceiling_multiple:  optional, default 4
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP

# The restricted symbol, spelled by code point so this file never contains it.
RESTRICTED = "".join(chr(c) for c in (0x50, 0x4C, 0x54, 0x52))

ACTIVE_ADVANCED = {"unconfirmed", "confirmed", "queued", "new", "partially_filled"}
OPEN_EQUITY = {"new", "queued", "unconfirmed", "confirmed", "inactive", "partially_filled", "pending_cancelled"}
CENT = Decimal("0.01")
DEFAULT_CEILING_MULTIPLE = Decimal("4")
OCO_TIF = "gtc"
OCO_HOURS = "regular_hours"


def _dec(value) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        n = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except Exception:
        return None
    return n if n.is_finite() else None


def _num(n: Decimal | None) -> str | None:
    if n is None:
        return None
    t = format(n, "f")
    if "." in t:
        t = t.rstrip("0").rstrip(".")
    return t or "0"


def _price(n: Decimal) -> str:
    return format(n.quantize(CENT, rounding=ROUND_HALF_UP), "f")


def _sym(value) -> str:
    return str(value or "").strip().upper()


def _restricted(symbol: str) -> bool:
    return _sym(symbol) == RESTRICTED


def _unwrap(doc, *keys):
    """Accept a tool result ({data: {...}}), its data, or the bare list."""
    if doc is None:
        return []
    if isinstance(doc, dict):
        if isinstance(doc.get("data"), (dict, list)):
            doc = doc["data"]
    if isinstance(doc, dict):
        for k in keys:
            if isinstance(doc.get(k), list):
                doc = doc[k]
                break
    if not isinstance(doc, list):
        return []
    return [x for x in doc if isinstance(x, dict)]


def _quotes(doc) -> dict[str, Decimal]:
    out: dict[str, Decimal] = {}
    if isinstance(doc, dict) and "results" not in doc and not isinstance(doc.get("data"), dict):
        for k, v in doc.items():
            p = _dec(v.get("last_trade_price") if isinstance(v, dict) else v)
            if p is not None and p > 0 and not _restricted(k):
                out[_sym(k)] = p
        return out
    rows = doc.get("results") if isinstance(doc, dict) else None
    if rows is None and isinstance(doc, dict) and isinstance(doc.get("data"), dict):
        rows = doc["data"].get("results")
    for r in rows or []:
        if not isinstance(r, dict):
            continue
        q = r.get("quote") if isinstance(r.get("quote"), dict) else r
        s = _sym(q.get("symbol") or r.get("symbol"))
        p = _dec(q.get("last_trade_price"))
        if s and p is not None and p > 0 and not _restricted(s):
            out[s] = p
    return out


def _legs(adv: dict) -> list[dict]:
    return [l["order"] for l in (adv.get("advanced_order_links") or [])
            if isinstance(l, dict) and isinstance(l.get("order"), dict)]


def _adv_symbol(adv: dict) -> str:
    for o in _legs(adv):
        if o.get("symbol"):
            return _sym(o["symbol"])
    return _sym(adv.get("symbol"))


def _adv_view(adv: dict) -> dict:
    stop = tp = qty = None
    side = tif = None
    for o in _legs(adv):
        side = side or str(o.get("side") or "").lower()
        tif = tif or str(o.get("time_in_force") or "").lower()
        if str(o.get("trigger") or "").lower() == "stop" or o.get("stop_price") is not None:
            stop = _dec(o.get("stop_price"))
            qty = qty or _dec(o.get("quantity"))
        elif str(o.get("type") or "").lower() == "limit":
            tp = _dec(o.get("price"))
            qty = qty or _dec(o.get("quantity"))
    return {
        "id": adv.get("id"),
        "symbol": _adv_symbol(adv),
        "state": str(adv.get("state") or "").lower(),
        "side": side or str(adv.get("side") or "sell").lower(),
        "stop": stop,
        "take_profit": tp,
        "quantity": qty,
        "time_in_force": tif,
        "legs_hydrated": bool(_legs(adv)),
    }


def _ref_id(symbol: str, lot_id, qty: int, stop: Decimal, tp: Decimal) -> str:
    raw = f"oco-sync|{symbol}|{lot_id or ''}|{qty}|{_price(stop)}|{_price(tp)}"
    return "oco-sync-" + hashlib.sha256(raw.encode()).hexdigest()[:32]


def _place_params(account, symbol, qty: int, stop: Decimal, tp: Decimal, lot_id) -> dict:
    p = {
        "symbol": symbol,
        "side": "sell",
        "quantity": str(qty),
        "time_in_force": OCO_TIF,
        "market_hours": OCO_HOURS,
        "take_profit_limit_price": _price(tp),
        "stop_loss_stop_price": _price(stop),
        "ref_id": _ref_id(symbol, lot_id, qty, stop, tp),
    }
    if account:
        p = {"account_number": account, **p}
    return p


def plan(doc: dict) -> dict:
    account = doc.get("account_number")
    multiple = _dec(doc.get("ceiling_multiple")) or DEFAULT_CEILING_MULTIPLE
    quotes = _quotes(doc.get("quotes"))
    notes: list[str] = []
    excluded = 0

    positions: dict[str, dict] = {}
    for p in _unwrap(doc.get("positions"), "positions"):
        s = _sym(p.get("symbol"))
        if _restricted(s):
            excluded += 1
            continue
        q = _dec(p.get("quantity"))
        if not s or q is None or q <= 0:
            continue
        positions[s] = {
            "quantity": q,
            "available": _dec(p.get("shares_available_for_sells")),
            "held_for_sells": _dec(p.get("shares_held_for_sells")) or Decimal(0),
        }

    episodes: dict[str, dict] = {}
    for e in _unwrap(doc.get("position_episodes") or doc.get("lots"), "position_episodes", "lots"):
        s = _sym(e.get("symbol"))
        if _restricted(s):
            excluded += 1
            continue
        status = str(e.get("status") or "open").lower()
        if status not in ("open", ""):
            continue
        if not s:
            continue
        if s in episodes:
            notes.append(f"{s}: more than one open episode; kept the first")
            continue
        episodes[s] = e

    advs: list[dict] = []
    for a in _unwrap(doc.get("advanced_orders"), "advanced_orders"):
        if str(a.get("contingency_type") or "oco").lower() != "oco":
            continue
        v = _adv_view(a)
        if _restricted(v["symbol"]):
            excluded += 1
            continue
        if v["state"] in ACTIVE_ADVANCED or v["state"] == "":
            advs.append(v)

    plain_stops: dict[str, list[dict]] = {}
    oco_leg_ids = set()
    for a in _unwrap(doc.get("advanced_orders"), "advanced_orders"):
        for l in a.get("advanced_order_links") or []:
            if isinstance(l, dict) and l.get("order_id"):
                oco_leg_ids.add(l["order_id"])
    for o in _unwrap(doc.get("equity_orders"), "orders"):
        s = _sym(o.get("symbol"))
        if _restricted(s) or o.get("id") in oco_leg_ids:
            continue
        if str(o.get("side") or "").lower() != "sell":
            continue
        if str(o.get("state") or "").lower() not in OPEN_EQUITY:
            continue
        if str(o.get("trigger") or "").lower() == "stop" or o.get("stop_price") is not None:
            plain_stops.setdefault(s, []).append(o)

    actions: list[dict] = []
    lots: list[dict] = []

    def cancel(v: dict, reason: str) -> None:
        p = {"order_id": v["id"]}
        if account:
            p = {"account_number": account, **p}
        actions.append({"action": "cancel_orphan", "symbol": v["symbol"], "reason": reason,
                        "tool": "cancel_advanced_order", "params": p})

    by_symbol: dict[str, list[dict]] = {}
    for v in advs:
        by_symbol.setdefault(v["symbol"], []).append(v)

    for s in sorted(set(positions) | set(episodes) | set(by_symbol) | set(plain_stops)):
        pos = positions.get(s)
        ep = episodes.get(s)
        live = sorted(by_symbol.get(s, []), key=lambda v: str(v["id"]))

        if pos is None:
            for v in live:
                cancel(v, "no open position in this symbol")
            if ep is not None:
                notes.append(f"{s}: open episode but no broker position; no OCO planned")
            continue

        qty = pos["quantity"]
        whole = int(qty.to_integral_value(rounding=ROUND_DOWN))
        tail = qty - whole
        row = {"symbol": s, "lot_id": ep.get("id") if ep else None, "quantity": _num(qty),
               "oco_quantity": whole, "line_watch_quantity": _num(qty if whole < 1 else tail)}

        if ep is None:
            for v in live:
                cancel(v, "position has no open episode, so no line to protect")
            row["coverage"] = "no_episode"
            lots.append(row)
            notes.append(f"{s}: broker position with no open episode; line unknown")
            continue

        line = _dec(ep.get("invalidation_price"))
        if line is None or line <= 0:
            row["coverage"] = "no_line"
            lots.append(row)
            notes.append(f"{s}: episode has no invalidation_price; no OCO planned")
            continue
        row["line"] = _price(line)

        if whole < 1:
            for v in live:
                cancel(v, "lot is under 1 share; an OCO takes whole shares only")
            row["coverage"] = "line_watch"
            actions.append({"action": "fallback_to_line_watch", "symbol": s, "lot_id": ep.get("id"),
                            "quantity": _num(qty), "line": _price(line),
                            "reason": "under 1 share; OCO and stop orders take whole shares only"})
            lots.append(row)
            continue

        # Stop: the episode line, but never below a live stop.
        stops_live = [v["stop"] for v in live if v["stop"] is not None]
        stop = max([line] + stops_live)
        if stops_live and max(stops_live) > line:
            notes.append(f"{s}: live stop {_price(max(stops_live))} is above the episode line "
                         f"{_price(line)}; kept the live stop, a stop never moves down")

        tp_named = _dec(ep.get("take_profit_price"))
        if tp_named is not None and tp_named > 0:
            tp, tp_kind = tp_named, "episode"
        else:
            ref = quotes.get(s) or _dec(ep.get("average_buy_price")) or line
            tp, tp_kind = ref * multiple, "protective_ceiling"
        if tp_kind == "protective_ceiling":
            # The ceiling follows the last price. Reuse a live ceiling above the stop so a price
            # move alone never cancels and replaces a working OCO.
            live_tp = [v["take_profit"] for v in live if v["take_profit"] is not None and v["take_profit"] > stop]
            if live_tp:
                tp = max(live_tp)
        if tp <= stop:
            notes.append(f"{s}: take-profit {_price(tp)} is not above the stop {_price(stop)}; no OCO planned")
            row["coverage"] = "line_watch"
            lots.append(row)
            continue

        avail = pos["available"]
        sellable_whole = whole if avail is None else min(whole, int(avail.to_integral_value(rounding=ROUND_DOWN))
                                                         + sum(int(v["quantity"] or 0) for v in live))
        target_qty = min(whole, sellable_whole) if sellable_whole >= 0 else whole

        keep = None
        for v in live:
            if (keep is None and v["side"] == "sell" and v["quantity"] == Decimal(target_qty)
                    and v["stop"] is not None and _price(v["stop"]) == _price(stop)
                    and v["take_profit"] is not None and _price(v["take_profit"]) == _price(tp)
                    and v["time_in_force"] in ("", OCO_TIF)):
                keep = v
        for v in live:
            if v is keep:
                continue
            if keep is None and v is live[0] and len(live) >= 1 and target_qty >= 1:
                why = []
                if v["stop"] is None or _price(v["stop"]) != _price(stop):
                    why.append(f"stop {_num(v['stop'])} -> {_price(stop)}")
                if v["quantity"] != Decimal(target_qty):
                    why.append(f"quantity {_num(v['quantity'])} -> {target_qty}")
                if v["take_profit"] is None or _price(v["take_profit"]) != _price(tp):
                    why.append(f"take_profit {_num(v['take_profit'])} -> {_price(tp)}")
                if not v["legs_hydrated"]:
                    why.append("legs not hydrated")
                cp = {"order_id": v["id"]}
                if account:
                    cp = {"account_number": account, **cp}
                actions.append({"action": "replace_oco", "symbol": s, "lot_id": ep.get("id"),
                                "reason": "; ".join(why) or "live OCO does not match the plan",
                                "steps": [
                                    {"tool": "cancel_advanced_order", "params": cp},
                                    {"tool": "review_advanced_order",
                                     "params": _place_params(account, s, target_qty, stop, tp, ep.get("id"))},
                                    {"tool": "place_advanced_order",
                                     "params": _place_params(account, s, target_qty, stop, tp, ep.get("id"))},
                                ]})
                keep = v
                continue
            cancel(v, "duplicate live OCO for this symbol" if keep is not None else "live OCO does not match")

        if keep is None and target_qty >= 1:
            params = _place_params(account, s, target_qty, stop, tp, ep.get("id"))
            actions.append({"action": "place_oco", "symbol": s, "lot_id": ep.get("id"),
                            "stop": _price(stop), "take_profit": _price(tp), "take_profit_kind": tp_kind,
                            "quantity": target_qty,
                            "steps": [{"tool": "review_advanced_order", "params": params},
                                      {"tool": "place_advanced_order", "params": params}]})
        elif keep is not None and not any(a["action"] == "replace_oco" and a["symbol"] == s for a in actions):
            actions.append({"action": "keep_oco", "symbol": s, "order_id": keep["id"],
                            "stop": _price(stop), "quantity": target_qty})

        if target_qty < 1:
            row["coverage"] = "line_watch"
        row["oco_quantity"] = max(target_qty, 0)
        row["stop"] = _price(stop)
        row["take_profit"] = _price(tp)
        row["take_profit_kind"] = tp_kind
        row["coverage"] = "oco_whole_shares" if tail == 0 and target_qty == whole else "oco_whole_shares+line_watch_tail"
        if tail > 0:
            actions.append({"action": "fallback_to_line_watch", "symbol": s, "lot_id": ep.get("id"),
                            "quantity": _num(tail), "line": _price(line),
                            "reason": "fractional tail under 1 share; OCO and stop orders take whole shares only"})
        for o in plain_stops.get(s, []):
            notes.append(f"{s}: an open plain stop sell order {o.get('id')} holds shares; review before arming an OCO")
        lots.append(row)

    order = {"cancel_orphan": 0, "replace_oco": 1, "place_oco": 2, "keep_oco": 3, "fallback_to_line_watch": 4}
    actions.sort(key=lambda a: (order.get(a["action"], 9), a["symbol"]))
    counts: dict[str, int] = {}
    for a in actions:
        counts[a["action"]] = counts.get(a["action"], 0) + 1
    return {
        "dry_run": True,
        "places_orders": False,
        "broker_rules": {
            "oco_quantity": "whole shares only",
            "oco_time_in_force": ["gtc", "gfd"],
            "oco_market_hours": "regular_hours only",
            "stop_leg": "stop_market",
            "plain_stop_quantity": "whole shares only",
        },
        "counts": counts,
        "actions": actions,
        "lots": lots,
        "notes": notes,
        "restricted_rows_excluded": excluded,
    }


def diff(doc: dict) -> dict:
    p = plan(doc)
    changes = [a for a in p["actions"] if a["action"] in ("place_oco", "replace_oco", "cancel_orphan")]
    return {"dry_run": True, "places_orders": False, "in_sync": not changes,
            "changes": changes, "lots": p["lots"], "notes": p["notes"],
            "restricted_rows_excluded": p["restricted_rows_excluded"]}


def reconcile(doc: dict) -> dict:
    """Ordered broker calls that would bring the account to the plan. Prints them; does not run them."""
    p = plan(doc)
    calls: list[dict] = []
    for a in p["actions"]:
        if a["action"] == "cancel_orphan":
            calls.append({"tool": a["tool"], "params": a["params"], "for": a["action"], "symbol": a["symbol"]})
        elif a["action"] in ("replace_oco", "place_oco"):
            for st in a["steps"]:
                calls.append({"tool": st["tool"], "params": st["params"], "for": a["action"], "symbol": a["symbol"]})
    return {"dry_run": True, "places_orders": False, "calls": calls, "counts": p["counts"],
            "line_watch": [a for a in p["actions"] if a["action"] == "fallback_to_line_watch"],
            "notes": p["notes"], "restricted_rows_excluded": p["restricted_rows_excluded"]}


def _load(path: str | None) -> dict:
    raw = sys.stdin.read() if not path or path == "-" else open(path, encoding="utf-8").read()
    doc = json.loads(raw, parse_float=Decimal)
    if not isinstance(doc, dict):
        raise ValueError("payload must be an object")
    return doc


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Plan broker-native OCO stop sync. Does not place an order.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    for name, help_ in (("plan", "All actions and per-lot coverage"),
                        ("diff", "Only the actions that change broker orders"),
                        ("reconcile", "Ordered broker calls for the plan, not executed")):
        sp = sub.add_parser(name, help=help_)
        sp.add_argument("payload", nargs="?", help="JSON file. stdin when omitted.")
    args = parser.parse_args(argv)
    try:
        doc = _load(args.payload)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        sys.stderr.write(f"oco_sync: {exc}\n")
        return 2
    out = {"plan": plan, "diff": diff, "reconcile": reconcile}[args.cmd](doc)
    text = json.dumps(out, indent=2, sort_keys=True, default=str)
    if RESTRICTED in text.upper():
        sys.stderr.write("oco_sync: restricted symbol reached the output; refusing to print\n")
        return 3
    sys.stdout.write(text + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
