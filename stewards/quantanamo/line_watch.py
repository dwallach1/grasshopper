#!/usr/bin/env python3
"""QUANTANAMO line watch: one regular-hours check of open equity lots against their exit lines.

On each poll the price is the regular-session low since the last poll. Minute bars in that
window carry it. When those bars are absent, the day's low since the previous check carries
it, if that low's time is known or the previous check was at or before the session open.
A print at or below the lot's line is a line exit, the same touch as a mark at or below
invalidation_price. The run notes name the bar and its timestamp.

MRVL on 2026-12-04 printed 147.83 between 10:10 and 10:20 ET, under its 148.43 line, and
was back above the line by the next quote. A poll that read only the latest trade sold
the lot later at 150.88.

Premarket and after-hours prints stay out. A gap is judged on regular-session trades,
starting at the open. This script does not place an order, and it does not change a line,
a size, or any other rule.

  python3 stewards/quantanamo/line_watch.py judge payload.json
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal


FALLBACK_LOG = "no regular-session bars since the last poll; compared the last trade"
EXTENDED_LOG = "print is outside the regular session; only a regular-session bar counts"
UNCHECKED_LOG = "no regular-session bars since the last poll, and no last trade to compare"


def _calendar():
    """NYSE session close lives in pass_marks.py, copied beside this file on the box."""
    here = os.path.dirname(os.path.abspath(__file__))
    if here not in sys.path:
        sys.path.insert(0, here)
    import pass_marks
    return pass_marks


def _iso(at: datetime) -> str:
    return _calendar().iso_z(at)


def _parse_ts(value) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return _calendar().parse_ts(value)


def _parse_date(value) -> date | None:
    if isinstance(value, datetime):
        return value.astimezone(_calendar().ET).date()
    if isinstance(value, date):
        return value
    text = str(value or "").strip()
    if len(text) >= 10:
        try:
            return date.fromisoformat(text[:10])
        except ValueError:
            return None
    return None


def _date_only(value) -> bool:
    if isinstance(value, datetime):
        return False
    if isinstance(value, date):
        return True
    text = str(value or "").strip()
    if len(text) != 10:
        return False
    try:
        date.fromisoformat(text)
    except ValueError:
        return False
    return True


def _decimal(value, *, allow_zero: bool = False) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = value if isinstance(value, Decimal) else Decimal(str(value).strip())
    except Exception:
        return None
    if not number.is_finite():
        return None
    if number < 0 or (number == 0 and not allow_zero):
        return None
    return number


def _money(number: Decimal) -> str:
    text = format(number, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def equity_session(at: datetime) -> str:
    """pre, rth, post, or closed. rth matches the NYSE core session, 13:00 on an early close."""
    pm = _calendar()
    local = at.astimezone(pm.ET)
    kind = pm.NYSE_CALENDAR.get(local.date().isoformat())
    if local.weekday() >= 5 or kind == "holiday":
        return "closed"
    tod = local.time()
    close = pm.EARLY_CLOSE if kind == "early_close" else pm.REGULAR_CLOSE
    post_end = time(17, 0) if kind == "early_close" else time(20, 0)
    if time(4, 0) <= tod < time(9, 30):
        return "pre"
    if time(9, 30) <= tod < close:
        return "rth"
    if close <= tod < post_end:
        return "post"
    return "closed"


def session_open_at(day: date) -> datetime | None:
    pm = _calendar()
    if pm.session_close_at(day) is None:
        return None
    return datetime.combine(day, time(9, 30), tzinfo=pm.ET)


def _window_start(since: datetime | None, now: datetime, opened_at: datetime | None) -> datetime | None:
    """Prints strictly before this instant are the previous check's, or before the lot existed."""
    start = since
    if start is None:
        local = now.astimezone(_calendar().ET)
        start = session_open_at(local.date())
        if start is None or now < start:
            return opened_at
    if opened_at is not None and (start is None or opened_at > start):
        start = opened_at
    return start


def _bar_rows(payload, symbol: str) -> list | None:
    """None when the payload is not a bar response. [] when it is and lists nothing for the symbol."""
    if payload is None:
        return None
    if isinstance(payload, list):
        return payload
    if not isinstance(payload, dict):
        return None
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    if isinstance(data.get("prices"), list):
        return data["prices"]
    historicals = data.get("historicals")
    if isinstance(historicals, list):
        return historicals
    results = data.get("results")
    if isinstance(results, list):
        rows = []
        want = symbol.upper()
        for item in results:
            if not isinstance(item, dict):
                continue
            named = str(item.get("symbol") or item.get("ticker") or "").upper()
            if named and named != want:
                continue
            nested = item.get("historicals")
            if isinstance(nested, list):
                rows.extend(nested)
            elif any(item.get(key) is not None for key in ("low", "low_price", "open", "open_price", "time", "begins_at")):
                rows.append(item)
        return rows
    return None


def normalize_bar(row: dict, symbol: str | None = None) -> dict | None:
    """One real bar. Interpolated and zero-volume bars are dropped. A date-only bar is the session day."""
    if not isinstance(row, dict):
        return None
    if row.get("interpolated") is True or str(row.get("interpolated") or "").lower() == "true":
        return None
    ticker = str(row.get("symbol") or row.get("ticker") or "").upper()
    if symbol and ticker and ticker != symbol.upper():
        return None
    volume = row.get("volume")
    if volume is not None and str(volume).strip() != "":
        vol = _decimal(volume, allow_zero=True)
        if vol is None or vol <= 0:
            return None
    low = _decimal(row.get("low") if row.get("low") is not None else row.get("low_price"))
    if low is None:
        return None
    interval = str(row.get("interval") or "").lower()
    raw_time = row.get("begins_at") or row.get("time") or row.get("date") or row.get("low_at")
    kind = "day" if interval in {"day", "1d"} or _date_only(raw_time) else "minute"
    if kind == "day":
        day = _parse_date(raw_time)
        if day is None:
            return None
        begins = session_open_at(day)
        if begins is None:
            return None
        session = "rth"
        bar_time = day.isoformat()
        interval_name = "day"
    else:
        begins = _parse_ts(raw_time)
        if begins is None:
            return None
        session = equity_session(begins)
        bar_time = _iso(begins)
        interval_name = interval or "minute"
    return {
        "symbol": ticker or (symbol or "").upper(),
        "interval": interval_name,
        "kind": kind,
        "session": session,
        "begins_at": begins,
        "low": low,
        "bar_time": bar_time,
    }


def parse_bars(payload, symbol: str) -> list[dict] | None:
    """Real bars for symbol. None means the payload could not be read."""
    rows = _bar_rows(payload, symbol)
    if rows is None:
        return None
    found = []
    for row in rows:
        bar = normalize_bar(row, symbol)
        if bar is not None:
            found.append(bar)
    found.sort(key=lambda bar: bar["begins_at"])
    return found


def parse_last_trade(payload) -> dict | None:
    """A last trade with its own timestamp. A quote with no time is not usable."""
    if payload is None:
        return None
    if isinstance(payload, list):
        payload = payload[0] if payload else None
    if not isinstance(payload, dict):
        return None
    quote = payload.get("quote") if isinstance(payload.get("quote"), dict) else payload
    data = quote.get("data") if isinstance(quote.get("data"), dict) else quote
    if isinstance(data.get("results"), list) and data["results"]:
        first = data["results"][0]
        if isinstance(first, dict):
            data = first.get("quote") if isinstance(first.get("quote"), dict) else first
    price = _decimal(data.get("price") if data.get("price") is not None else data.get("last_trade_price"))
    at = _parse_ts(data.get("at") or data.get("venue_last_trade_time") or data.get("time"))
    if price is None or at is None:
        return None
    return {"price": price, "at": at}


def parse_session_low(payload) -> dict | None:
    """The day's low since the previous check, with the time that low printed."""
    if not isinstance(payload, dict):
        return None
    low = _decimal(payload.get("low") if payload.get("low") is not None else payload.get("low_price"))
    at = _parse_ts(payload.get("at") or payload.get("low_at") or payload.get("begins_at") or payload.get("time"))
    if low is None or at is None:
        return None
    return {"low": low, "at": at}


def _in_window(at: datetime, start: datetime | None, now: datetime) -> bool:
    if start is not None and at < start:
        return False
    return at <= now


# Robinhood intraday interval names. A bar covers [begins_at, begins_at + span).
_BAR_SPANS = {
    "15second": timedelta(seconds=15),
    "30second": timedelta(seconds=30),
    "minute": timedelta(minutes=1),
    "5minute": timedelta(minutes=5),
    "10minute": timedelta(minutes=10),
    "30minute": timedelta(minutes=30),
    "hour": timedelta(hours=1),
    "4hour": timedelta(hours=4),
}


def _covers(bar: dict, start: datetime | None, now: datetime) -> bool:
    """True when the bar can contain a print after the previous check and at or before now."""
    begins = bar["begins_at"]
    if begins > now:
        return False
    span = _BAR_SPANS.get(bar["interval"])
    if start is None:
        return True
    if span is None:
        return begins >= start
    return begins + span > start


def _record_bar(bar: dict) -> dict:
    return {
        "symbol": bar["symbol"],
        "interval": bar["interval"],
        "low": _money(bar["low"]),
        "begins_at": _iso(bar["begins_at"]),
        "session": bar["session"],
        "bar_time": bar["bar_time"],
    }


def _trade_record(trade: dict | None) -> dict | None:
    if trade is None:
        return None
    return {"price": _money(trade["price"]), "at": _iso(trade["at"])}


def judge_line(*, line, bars, last_trade, since, now, session_low=None, symbol: str = "",
                opened_at=None) -> dict:
    """One lot. line_exit when a regular-session print since the last poll is at or below the line.

    bars None, or no regular-session bar in the window, falls back to the last trade when that
    trade itself is a regular-session print, and the result says so. An after-hours print at or
    below the line is hold with review_at_open, the same as a gap judged at the next open.
    """
    symbol = symbol.upper()
    level = _decimal(line)
    now_at = _parse_ts(now)
    if now_at is None:
        raise ValueError("now is required")
    start = _window_start(_parse_ts(since), now_at, _parse_ts(opened_at))
    trade = last_trade if isinstance(last_trade, dict) and "price" in last_trade else parse_last_trade(last_trade)
    if trade is not None:
        trade = {"price": _decimal(trade.get("price")), "at": _parse_ts(trade.get("at"))}
        if trade["price"] is None or trade["at"] is None:
            trade = None
    low_since = session_low if isinstance(session_low, dict) and "low" in session_low else parse_session_low(session_low)
    if low_since is not None:
        low_since = {"low": _decimal(low_since.get("low")), "at": _parse_ts(low_since.get("at"))}
        if low_since["low"] is None or low_since["at"] is None:
            low_since = None
    parsed: list[dict] | None
    if bars is None:
        parsed = None
    elif isinstance(bars, list) and (not bars or isinstance(bars[0], dict) and "begins_at" in bars[0] and isinstance(bars[0].get("begins_at"), datetime)):
        parsed = [bar for bar in bars if isinstance(bar, dict)]
    else:
        parsed = parse_bars(bars, symbol) if not isinstance(bars, list) else [
            bar for row in bars if (bar := normalize_bar(row, symbol or None)) is not None
        ]
    base = {
        "symbol": symbol,
        "line": None if level is None else _money(level),
        "decision": "no_line",
        "price_source": "none",
        "trigger_bar": None,
        "trigger_trade": None,
        "trigger_at": None,
        "trigger_low": None,
        "last_trade": _trade_record(trade),
        "log": None,
        "review_at_open": False,
        "checked_since": None if start is None else _iso(start),
    }
    if level is None:
        return base

    minute_bars = []
    day_bars = []
    extended = []
    for bar in parsed or []:
        if bar["kind"] == "day":
            # The day's low has no print time. It counts only when the whole session is
            # after the previous check, which is true when that check was at or before the open.
            if _in_window(bar["begins_at"], start, now_at) and (start is None or start <= bar["begins_at"]):
                day_bars.append(bar)
            continue
        if not _covers(bar, start, now_at):
            continue
        if bar["session"] == "rth":
            minute_bars.append(bar)
        elif bar["session"] in {"pre", "post"}:
            extended.append(bar)

    session_hit = None
    if low_since is not None and equity_session(low_since["at"]) == "rth" and _in_window(low_since["at"], start, now_at):
        session_hit = {
            "symbol": symbol,
            "interval": "session_low",
            "kind": "minute",
            "session": "rth",
            "begins_at": low_since["at"],
            "low": low_since["low"],
            "bar_time": _iso(low_since["at"]),
        }

    trade_in_window = trade is not None and _in_window(trade["at"], start, now_at)
    trade_session = equity_session(trade["at"]) if trade_in_window else None
    had_regular_bar = bool(minute_bars or day_bars or session_hit is not None)

    touches = []
    for bar in minute_bars:
        if bar["low"] <= level:
            touches.append((bar["begins_at"], 0, "minute_bar", bar))
    if session_hit is not None and session_hit["low"] <= level:
        touches.append((session_hit["begins_at"], 1, "session_low", session_hit))
    for bar in day_bars:
        if bar["low"] <= level:
            touches.append((bar["begins_at"], 2, "day_bar", bar))
    if trade_session == "rth" and trade["price"] <= level:
        touches.append((trade["at"], 3, "last_trade", None))

    extended_under = any(bar["low"] <= level for bar in extended) or (
        trade_session in {"pre", "post"} and trade["price"] <= level
    )

    if touches:
        touches.sort(key=lambda item: (item[0], item[1]))
        at, _rank, source, bar = touches[0]
        base.update({
            "decision": "line_exit",
            "price_source": source,
            "trigger_at": _iso(at),
            "trigger_low": _money(bar["low"] if bar is not None else trade["price"]),
            "review_at_open": False,
        })
        if bar is not None:
            base["trigger_bar"] = _record_bar(bar)
        else:
            base["trigger_trade"] = _trade_record(trade)
            if not had_regular_bar:
                base["log"] = FALLBACK_LOG
        return base

    if had_regular_bar:
        source = "minute_bar" if minute_bars else "session_low" if session_hit is not None else "day_bar"
        base.update({"decision": "hold", "price_source": source, "review_at_open": False})
        return base

    if trade_session == "rth":
        base.update({
            "decision": "hold",
            "price_source": "last_trade",
            "log": FALLBACK_LOG,
            "review_at_open": False,
        })
        return base

    if extended_under:
        base.update({
            "decision": "hold",
            "price_source": "none",
            "log": EXTENDED_LOG,
            "review_at_open": True,
        })
        return base

    if extended or trade_session in {"pre", "post", "closed"}:
        base.update({
            "decision": "hold",
            "price_source": "none",
            "log": EXTENDED_LOG,
            "review_at_open": extended_under,
        })
        return base

    base.update({"decision": "unchecked", "price_source": "none", "log": UNCHECKED_LOG})
    return base


def _summary(rows: list[dict]) -> tuple[str, str]:
    exits = [row for row in rows if row["decision"] == "line_exit"]
    if not exits:
        return "No line exit", "No open lot printed at or below its line on a regular-session bar since the last poll."
    parts = []
    for row in exits:
        if row["trigger_bar"] is not None:
            bar = row["trigger_bar"]
            parts.append(
                f"{row['symbol']} {bar['interval']} bar at {bar['begins_at']} low {bar['low']} "
                f"is at or below its {row['line']} line."
            )
        else:
            trade = row["trigger_trade"]
            parts.append(
                f"{row['symbol']} last trade {trade['price']} at {trade['at']} "
                f"is at or below its {row['line']} line."
            )
    names = ", ".join(row["symbol"] for row in exits)
    headline = f"{names} line exit" if len(exits) == 1 else f"{len(exits)} line exits"
    return headline, " ".join(parts)


def poll_notes(lots, *, bars=None, last_trades=None, session_lows=None, last_poll_at=None, now=None) -> dict:
    """Run notes for one poll. outcome is passed, failed, or skipped. The triggering bar is on each exit."""
    now_at = _parse_ts(now) or datetime.now(timezone.utc)
    bars = bars or {}
    last_trades = last_trades or {}
    session_lows = session_lows or {}
    rows = []
    for lot in lots or []:
        symbol = str(lot.get("symbol") or "").upper()
        raw_bars = bars.get(symbol) if isinstance(bars, dict) else None
        if symbol in bars and raw_bars is None:
            raw_bars = []
        row = judge_line(
            line=lot.get("invalidation_price") if lot.get("invalidation_price") is not None else lot.get("line"),
            bars=raw_bars if symbol in (bars or {}) else None,
            last_trade=(last_trades or {}).get(symbol),
            session_low=(session_lows or {}).get(symbol),
            since=last_poll_at,
            now=now_at,
            symbol=symbol,
            opened_at=lot.get("opened_at"),
        )
        row["lot_id"] = None if lot.get("id") is None else str(lot.get("id"))
        rows.append(row)
    logs = [f"{row['symbol']}: {row['log']}" for row in rows if row.get("log")]
    headline, summary = _summary(rows)
    if not rows:
        outcome = "skipped"
        headline, summary = "No open equity lots", "The line watch had no open lot to check."
    elif any(row["decision"] == "unchecked" for row in rows):
        outcome = "failed"
    else:
        outcome = "passed"
    triggers = []
    for row in rows:
        if row["decision"] != "line_exit":
            continue
        triggers.append({
            "symbol": row["symbol"],
            "lot_id": row["lot_id"],
            "line": row["line"],
            "price_source": row["price_source"],
            "trigger_bar": row["trigger_bar"],
            "trigger_trade": row["trigger_trade"],
            "trigger_at": row["trigger_at"],
            "trigger_low": row["trigger_low"],
        })
    return {
        "outcome": outcome,
        "headline": headline,
        "summary": summary,
        "learnings": logs,
        "checked_since": None if last_poll_at is None else _iso(_parse_ts(last_poll_at)),
        "checked_at": _iso(now_at),
        "triggers": triggers,
        "lots": rows,
    }


def _load_payload(path: str | None) -> dict:
    raw = sys.stdin.read() if not path or path == "-" else open(path, encoding="utf-8").read()
    doc = json.loads(raw)
    if not isinstance(doc, dict):
        raise ValueError("payload must be an object")
    return doc


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Judge open equity lots against their exit lines. Does not place an order.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    judge = sub.add_parser("judge", help="Print the run notes for one poll")
    judge.add_argument("payload", nargs="?", help="JSON file. stdin when omitted.")
    args = parser.parse_args(argv)
    if args.cmd != "judge":
        return 2
    try:
        doc = _load_payload(args.payload)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        sys.stderr.write(f"line_watch: {exc}\n")
        return 2
    notes = poll_notes(
        doc.get("lots") or [],
        bars=doc.get("bars"),
        last_trades=doc.get("last_trades"),
        session_lows=doc.get("session_lows"),
        last_poll_at=doc.get("last_poll_at"),
        now=doc.get("now"),
    )
    sys.stdout.write(json.dumps(notes, indent=2, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
