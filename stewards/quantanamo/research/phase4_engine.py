"""Phase-4 rules. Entries and exits are the frozen specs. Missing data skips the name."""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import numpy as np

from phase4_stats import bootstrap_diff, net_return, summarize
from phase4_universe import Membership

ET = ZoneInfo("America/New_York")
BLOCK_ITEMS = frozenset({"1.01", "1.02", "2.01", "2.02", "2.05", "2.06", "3.01", "4.02", "5.02", "5.03"})
ETFS = ("XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY")


def liquid(market: "Market", symbol: str, day: date) -> bool:
    i = market.index.get(day)
    if i is None or i < 19:
        return False
    dollars = []
    for session in market.sessions[i - 19:i + 1]:
        bar = market.bar(symbol, session)
        if bar is None or not bar.get("volume"):
            continue
        dollars.append(float(bar["close"]) * float(bar["volume"]))
    if len(dollars) < 20:
        return False
    dollars.sort()
    bar = market.bar(symbol, day)
    return bar is not None and float(bar["close"]) >= 10 and dollars[len(dollars) // 2] >= 25_000_000


def parse_day(value: str) -> date | None:
    """SEC bulk files use 30-MAR-2010. Submissions JSON uses 2010-03-30."""
    text = str(value or "").strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%d-%b-%Y"):
        try:
            return datetime.strptime(text[:11] if fmt == "%d-%b-%Y" else text[:10], fmt).date()
        except ValueError:
            continue
    return None


def week_key(day: date) -> str:
    iso = day.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def exit_on_close(entry: float, bars: list[dict], *, hold: int, stop: float,
                  target: float | None = None, recover: float | None = None) -> tuple[float, str, str] | None:
    """Stop and target use the daily close. `hold` is the session count after the entry session."""
    for i, bar in enumerate(bars):
        close = float(bar["close"])
        if close <= entry * stop:
            return close, "stop", bar["day"]
        if target is not None and close >= entry * target:
            return close, "target", bar["day"]
        if recover is not None and bar.get("adj") is not None and float(bar["adj"]) >= recover:
            return close, "recover", bar["day"]
        if i == hold:
            return close, "time", bar["day"]
    return None


def _reaction(accepted: str, sessions: list[date], index: dict[date, int]) -> date | None:
    if not accepted:
        return None
    try:
        stamp = datetime.fromisoformat(accepted.replace("Z", "+00:00"))
    except ValueError:
        return None
    local = stamp.astimezone(ET)
    day = local.date()
    minutes = local.hour * 60 + local.minute
    if day not in index:
        return _first_after(day, sessions)
    if minutes < 9 * 60 + 30:
        return day
    if minutes >= 16 * 60:
        return _first_after(day, sessions)
    return day


def _first_after(day: date, sessions: list[date]) -> date | None:
    for session in sessions:
        if session > day:
            return session
    return None


def _items_block(items: str) -> bool:
    parts = [part.strip() for part in (items or "").split(",") if part.strip()]
    if not parts:
        return True
    return any(part in BLOCK_ITEMS for part in parts)


def load_jsonl(path) -> list[dict]:
    rows = []
    with path.open() as handle:
        for line in handle:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def load_sector_map(path) -> list[dict]:
    return json.loads(path.read_text())["ranges"]


def sector_etf(sic: str | None, day: date, ranges: list[dict]) -> str | None:
    if not sic or not str(sic).isdigit():
        return None
    code = int(sic)
    for row in ranges:
        if row["sic_from"] <= code <= row["sic_to"]:
            before = row.get("before")
            if before and day.isoformat() < before["until"]:
                return before["etf"]
            return row["etf"]
    return None


class Market:
    def __init__(self, bars: dict[str, dict[date, dict]]):
        self.bars = bars
        self.sessions = sorted(bars["SPY"])
        self.index = {day: i for i, day in enumerate(self.sessions)}

    def bar(self, symbol: str, day: date) -> dict | None:
        return self.bars.get(symbol, {}).get(day)

    def ahead(self, symbol: str, day: date, count: int) -> list[dict]:
        start = self.index.get(day)
        if start is None:
            return []
        out = []
        for session in self.sessions[start: start + count + 1]:
            bar = self.bar(symbol, session)
            if bar is None:
                break
            out.append({"day": session.isoformat(), **bar})
        return out


def book(signals: list[dict], *, max_new: int, max_concurrent: int, side_bp: float,
         market: Market) -> list[dict]:
    """Take signals in time order, then rank. A lot frees the session after its exit close."""
    ordered = sorted(signals, key=lambda row: (row["entry_day"], row.get("rank", 0), row["symbol"]))
    open_until: list[tuple[str, date]] = []
    taken_week: dict[str, int] = defaultdict(int)
    trades = []
    for signal in ordered:
        entry_day = signal["entry_day"]
        open_until = [(symbol, exit_day) for symbol, exit_day in open_until if exit_day >= entry_day]
        if taken_week[signal["week"]] >= max_new or len(open_until) >= max_concurrent:
            continue
        if any(symbol == signal["symbol"] for symbol, _exit in open_until):
            continue
        entry_bar = market.bar(signal["symbol"], entry_day)
        if entry_bar is None:
            continue
        entry = float(entry_bar["open"])
        if entry <= 0:
            continue
        path = market.ahead(signal["symbol"], entry_day, signal["hold"] + 2)
        if len(path) <= signal["hold"]:
            continue
        got = exit_on_close(
            entry, path, hold=signal["hold"], stop=signal["stop"],
            target=signal.get("target"), recover=signal.get("recover"),
        )
        if got is None:
            continue
        exit_px, why, exit_name = got
        exit_day = date.fromisoformat(exit_name)
        spy_entry = market.bar("SPY", entry_day)
        spy_exit = market.bar("SPY", exit_day)
        if spy_entry is None or spy_exit is None or spy_entry["open"] <= 0:
            continue
        stock = net_return(entry, exit_px, side_bp)
        spy = float(spy_exit["close"]) / float(spy_entry["open"]) - 1
        trades.append({
            "symbol": signal["symbol"],
            "signal_day": signal["signal_day"].isoformat(),
            "entry_day": entry_day.isoformat(),
            "exit_day": exit_name,
            "week": signal["week"],
            "why": why,
            "entry_px": entry,
            "exit_px": exit_px,
            "net": stock,
            "spy": spy,
            "excess": stock - spy,
            "sector": signal.get("sector"),
        })
        open_until.append((signal["symbol"], exit_day))
        taken_week[signal["week"]] += 1
    return trades


def _arrays(market: Market, symbol: str) -> dict[str, np.ndarray] | None:
    bars = market.bars.get(symbol)
    if not bars:
        return None
    n = len(market.sessions)
    out = {key: np.full(n, np.nan) for key in ("open", "high", "low", "close", "adj", "volume")}
    for day, bar in bars.items():
        i = market.index.get(day)
        if i is None:
            continue
        for key in out:
            value = bar.get(key)
            if value is not None:
                out[key][i] = value
    return out


def _filing_maps(filings: list[dict], market: Market) -> tuple[dict[str, set[date]], dict[str, set[date]]]:
    earnings: dict[str, set[date]] = defaultdict(set)
    blocked: dict[str, set[date]] = defaultdict(set)
    for row in filings:
        if not str(row.get("form") or "").startswith("8-K"):
            continue
        session = _reaction(row.get("accepted") or "", market.sessions, market.index)
        if session is None and row.get("filed"):
            session = _first_after(date.fromisoformat(row["filed"]), market.sessions)
        if session is None:
            continue
        items = row.get("items") or ""
        if "2.02" in items:
            earnings[row["symbol"]].add(session)
        if _items_block(items):
            blocked[row["symbol"]].add(session)
    return earnings, blocked


def _near(days: set[date], center: date, sessions: list[date], index: dict[date, int], radius: int, *, back: bool) -> bool:
    i = index.get(center)
    if i is None:
        return True
    start = max(0, i - radius) if back else i
    end = i + 1 if not back else min(len(sessions), i + radius + 1)
    if back:
        window = sessions[max(0, i - radius): min(len(sessions), i + radius + 1)]
    else:
        window = sessions[start:end]
    return any(day in days for day in window)


def r1_signals(market: Market, membership: Membership, filings: list[dict], sic: dict[str, str],
               quality: dict[str, list[tuple[date, float]]], ranges: list[dict], *, volratio: bool,
               window: tuple[date, date]) -> list[dict]:
    earnings, blocked = _filing_maps(filings, market)
    arrays = {symbol: _arrays(market, symbol) for symbol in market.bars}
    sessions = market.sessions
    signals = []
    for i, day in enumerate(sessions):
        if i < 252 or i + 1 >= len(sessions):
            continue
        if day < window[0] or day > window[1]:
            continue
        members = membership.on(day)
        spy = arrays.get("SPY")
        if spy is None or not np.isfinite(spy["adj"][i]) or not np.isfinite(spy["adj"][i - 5]) or spy["adj"][i - 5] <= 0:
            continue
        mkt5 = spy["adj"][i] / spy["adj"][i - 5] - 1
        sector_r = {}
        for etf in ETFS:
            arr = arrays.get(etf)
            if arr is None or not np.isfinite(arr["adj"][i]) or not np.isfinite(arr["adj"][i - 5]) or arr["adj"][i - 5] <= 0:
                continue
            sector_r[etf] = arr["adj"][i] / arr["adj"][i - 5] - 1
        values = []
        for symbol in members:
            arr = arrays.get(symbol)
            if arr is None:
                continue
            if not np.isfinite(arr["adj"][i]) or not np.isfinite(arr["adj"][i - 5]) or arr["adj"][i - 5] <= 0:
                continue
            if not np.isfinite(arr["close"][i]) or arr["close"][i] < 10:
                continue
            etf = sector_etf(sic.get(symbol), day, ranges)
            if etf not in sector_r:
                continue
            dollars = arr["close"][i - 19:i + 1] * arr["volume"][i - 19:i + 1]
            if np.isfinite(dollars).sum() < 20 or float(np.nanmedian(dollars)) < 25_000_000:
                continue
            high = arr["high"][i - 251:i + 1]
            if np.isfinite(high).sum() < 200 or not np.isfinite(arr["close"][i]):
                continue
            if arr["close"][i] < 0.80 * np.nanmax(high):
                continue
            ratio = _latest(quality.get(symbol) or [], day)
            if ratio is None or ratio <= 0:
                continue
            if _near(earnings.get(symbol, set()), day, sessions, market.index, 5, back=True):
                continue
            if any(session in blocked.get(symbol, set()) for session in sessions[max(0, i - 5):i + 1]):
                continue
            recent = arr["volume"][i - 4:i + 1]
            prior = arr["volume"][i - 64:i - 4]
            if volratio:
                if np.isfinite(recent).sum() < 5 or np.isfinite(prior).sum() < 40 or np.nanmean(prior) <= 0:
                    continue
                if np.nanmean(recent) / np.nanmean(prior) > 1.5:
                    continue
            r5 = arr["adj"][i] / arr["adj"][i - 5] - 1
            x = r5 - 0.5 * mkt5 - 0.5 * sector_r[etf]
            values.append((symbol, x, float(arr["adj"][i - 5]), etf))
        if len(values) < 30:
            continue
        xs = np.array([row[1] for row in values])
        std = float(xs.std(ddof=1))
        if std <= 0:
            continue
        mean = float(xs.mean())
        ranked = []
        for symbol, x, reference, etf in values:
            z = (x - mean) / std
            if z <= -1.5 and x <= -0.04:
                ranked.append((z, symbol, reference, etf))
        ranked.sort()
        for z, symbol, reference, etf in ranked:
            signals.append({
                "symbol": symbol,
                "signal_day": day,
                "entry_day": sessions[i + 1],
                "week": week_key(day),
                "rank": z,
                "hold": 5,
                "stop": 0.93,
                "recover": reference,
                "sector": etf,
            })
    return signals


def _latest(series: list[tuple[date, float]], day: date) -> float | None:
    found = None
    for usable, value in series:
        if usable <= day:
            found = value
        else:
            break
    return found


def build_quality(frames: list[dict], symbols_for_cik: dict[int, list[str]]) -> dict[str, list[tuple[date, float]]]:
    grouped: dict[tuple[int, str], dict[str, float]] = defaultdict(dict)
    for row in frames:
        if row["tag"] not in {"GrossProfit", "Assets"}:
            continue
        grouped[(int(row["cik"]), row["end"])][row["tag"]] = float(row["val"])
    by_cik: dict[int, list[tuple[str, float, float]]] = defaultdict(list)
    for (cik, end), facts in grouped.items():
        if "GrossProfit" in facts and "Assets" in facts and facts["Assets"]:
            by_cik[cik].append((end, facts["GrossProfit"], facts["Assets"]))
    out: dict[str, list[tuple[date, float]]] = {}
    for cik, rows in by_cik.items():
        rows.sort()
        series = []
        for i, (end, _profit, assets) in enumerate(rows):
            window = rows[max(0, i - 3):i + 1]
            if len(window) < 4:
                continue
            ratio = sum(item[1] for item in window) / assets
            series.append((date.fromisoformat(end) + timedelta(days=45), ratio))
        for symbol in symbols_for_cik.get(cik, []):
            out[symbol] = series
    return out


def build_eps(frames: list[dict], symbols_for_cik: dict[int, list[str]]) -> dict[str, list[tuple[date, float]]]:
    by_cik: dict[int, list[tuple[str, float]]] = defaultdict(list)
    for row in frames:
        if row["tag"] == "EarningsPerShareDiluted":
            by_cik[int(row["cik"])].append((row["end"], float(row["val"])))
    out: dict[str, list[tuple[date, float]]] = {}
    for cik, rows in by_cik.items():
        rows = sorted(set(rows))
        series = []
        for i, (end, value) in enumerate(rows):
            if i < 4:
                continue
            prior = rows[i - 4][1]
            if prior == 0:
                continue
            yoy = 1.0 if value > prior else 0.0
            series.append((date.fromisoformat(end) + timedelta(days=45), yoy))
        for symbol in symbols_for_cik.get(cik, []):
            out[symbol] = series
    return out


def _habitual(series: list[tuple[date, float]], day: date) -> bool | None:
    past = [value for usable, value in series if usable <= day]
    if len(past) < 8:
        return None
    return sum(past[-8:]) >= 7


def p1_signals(market: Market, membership: Membership, filings: list[dict], eps: dict[str, list[tuple[date, float]]],
               *, habitual_only: bool, window: tuple[date, date]) -> list[dict]:
    signals = []
    seen = set()
    for row in filings:
        if "2.02" not in (row.get("items") or ""):
            continue
        reaction = _reaction(row.get("accepted") or "", market.sessions, market.index)
        if reaction is None:
            continue
        i = market.index[reaction]
        if i < 20:
            continue
        signal_day = market.sessions[i - 10]
        entry_day = market.sessions[i - 9]
        if (row["symbol"], reaction) in seen:
            continue
        seen.add((row["symbol"], reaction))
        if row["symbol"] not in membership.on(signal_day):
            continue
        if not liquid(market, row["symbol"], signal_day):
            continue
        arr_symbol = market.bar(row["symbol"], signal_day)
        if arr_symbol is None or float(arr_symbol["close"]) < 10:
            continue
        habit = _habitual(eps.get(row["symbol"]) or [], signal_day)
        if habitual_only and habit is not True:
            continue
        if not habitual_only and habit is True:
            continue
        start = market.bar(row["symbol"], market.sessions[i - 20])
        end = market.bar(row["symbol"], signal_day)
        if start is None or end is None or start["adj"] <= 0:
            continue
        if end["adj"] / start["adj"] - 1 > 0.08:
            continue
        if signal_day < window[0] or signal_day > window[1]:
            continue
        signals.append({
            "symbol": row["symbol"],
            "signal_day": signal_day,
            "entry_day": entry_day,
            "week": week_key(signal_day),
            "rank": 0,
            "hold": 8,
            "stop": 0.94,
            "habitual": habit,
        })
    return signals


def _flag(value: str) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "y", "yes"}


def _owner_ok(owner: dict) -> tuple[bool, bool]:
    relationship = (owner.get("relationship") or "").upper()
    title = (owner.get("title") or "").upper()
    officer = _flag(owner.get("officer")) or "OFFICER" in relationship
    director = _flag(owner.get("director")) or "DIRECTOR" in relationship
    text = relationship + " " + title
    chief = "CHIEF EXECUTIVE" in text or "CHIEF FINANCIAL" in text or "CEO" in text or "CFO" in text
    return officer or director, chief


def _entry_after_filing(accepted: str, filed: str, sessions: list[date], index: dict[date, int]) -> date | None:
    """Next open after the filing is known. A clock at or after 09:30 waits for the following session."""
    if accepted:
        try:
            local = datetime.fromisoformat(accepted.replace("Z", "+00:00")).astimezone(ET)
        except ValueError:
            local = None
        if local is not None:
            day = local.date()
            minutes = local.hour * 60 + local.minute
            if day in index and minutes < 9 * 60 + 30:
                return day
            return _first_after(day, sessions)
    if filed:
        filed_day = parse_day(filed)
        if filed_day is None:
            return None
        return _first_after(filed_day, sessions)
    return None


def i1_signals(market: Market, membership: Membership, insider: list[dict], filings: list[dict],
               *, window: tuple[date, date]) -> list[dict]:
    earnings, _blocked = _filing_maps(filings, market)
    accepted = {
        row.get("accession"): row.get("accepted") or ""
        for row in filings if str(row.get("form") or "").startswith("4")
    }
    history: dict[str, set[tuple[int, int]]] = defaultdict(set)
    raw = []
    for row in insider:
        if _flag(row.get("plan")):
            continue
        value = float(row["shares"]) * float(row["price"])
        if float(row["price"]) < 5 or value < 25_000:
            continue
        try:
            trans = parse_day(row.get("trans_date") or "")
        except ValueError:
            continue
        for owner in row.get("owners") or []:
            eligible, chief = _owner_ok(owner)
            if not eligible or not owner.get("cik"):
                continue
            history[owner["cik"]].add((trans.year, trans.month))
            raw.append({
                "symbol": row["symbol"],
                "owner": owner["cik"],
                "chief": chief,
                "value": value,
                "trans": trans,
                "price": float(row["price"]),
                "filed": row.get("filed") or "",
                "accepted": accepted.get(row.get("accession")) or "",
            })
    opportunistic = []
    for row in raw:
        months = history[row["owner"]]
        prior = (row["trans"].year - 1, row["trans"].month)
        older = (row["trans"].year - 2, row["trans"].month)
        if prior in months and older in months:
            continue
        opportunistic.append(row)
    by_symbol: dict[str, list[dict]] = defaultdict(list)
    for row in opportunistic:
        by_symbol[row["symbol"]].append(row)
    signals = []
    for symbol, rows in by_symbol.items():
        rows.sort(key=lambda item: (item["trans"], item["accepted"], item["owner"]))
        for i, row in enumerate(rows):
            window_rows = [
                other for other in rows
                if abs((other["trans"] - row["trans"]).days) <= 10 and other["trans"] <= row["trans"]
            ]
            owners = {other["owner"] for other in window_rows}
            same = sum(1 for other in window_rows if other["trans"] == row["trans"] and other["price"] == row["price"])
            if window_rows and same / len(window_rows) >= 0.80 and len(window_rows) >= 2:
                continue
            completes = len(owners) >= 2 or (row["chief"] and row["value"] >= 250_000)
            if not completes:
                continue
            entry_day = _entry_after_filing(row["accepted"], row["filed"], market.sessions, market.index)
            if entry_day is None or entry_day not in market.index:
                continue
            signal_i = market.index[entry_day] - 1
            if signal_i < 0:
                continue
            signal_day = market.sessions[signal_i]
            if signal_day < window[0] or signal_day > window[1]:
                continue
            if symbol not in membership.on(signal_day):
                continue
            if not liquid(market, symbol, signal_day):
                continue
            if any(session in earnings.get(symbol, set()) for session in market.sessions[market.index[entry_day]: market.index[entry_day] + 6]):
                continue
            prior = market.bar(symbol, signal_day)
            opened = market.bar(symbol, entry_day)
            if prior is None or opened is None or prior["close"] <= 0:
                continue
            if opened["open"] / prior["close"] - 1 > 0.05:
                continue
            signals.append({
                "symbol": symbol,
                "signal_day": signal_day,
                "entry_day": entry_day,
                "week": week_key(signal_day),
                "rank": -row["value"],
                "hold": 10,
                "stop": 0.92,
                "target": 1.15,
            })
    return signals


def add_equal_weight(trades: list[dict], market: Market, membership: Membership) -> None:
    for trade in trades:
        entry = date.fromisoformat(trade["entry_day"])
        exit_day = date.fromisoformat(trade["exit_day"])
        signal = date.fromisoformat(trade["signal_day"])
        rets = []
        for symbol in membership.on(signal):
            opened = market.bar(symbol, entry)
            closed = market.bar(symbol, exit_day)
            if opened and closed and opened["open"] > 0:
                rets.append(closed["close"] / opened["open"] - 1)
        trade["ew"] = None if not rets else trade["net"] - sum(rets) / len(rets)


def live_bundle(market: Market, membership: Membership, filings: list[dict],
                eps: dict[str, list[tuple[date, float]]], sic: dict[str, str], ranges: list[dict],
                *, window: tuple[date, date], side_bp: float) -> list[dict]:
    """The phase-3 owner bundle: 6-of-6 year-ago beats, skip a +5% run-up, 7% ratchet, red open."""
    import search
    pending = []
    seen = set()
    for row in filings:
        if "2.02" not in (row.get("items") or ""):
            continue
        reaction = _reaction(row.get("accepted") or "", market.sessions, market.index)
        if reaction is None:
            continue
        i = market.index[reaction]
        if i < 2:
            continue
        pre = market.sessions[i - 1]
        if pre < window[0] or pre > window[1] or (row["symbol"], reaction) in seen:
            continue
        seen.add((row["symbol"], reaction))
        if row["symbol"] not in membership.on(pre):
            continue
        past = [value for usable, value in eps.get(row["symbol"]) or [] if usable <= pre]
        if len(past) < 6 or sum(past[-6:]) < 6:
            continue
        pre_bar = market.bar(row["symbol"], pre)
        prev = market.bar(row["symbol"], market.sessions[i - 2])
        reaction_bar = market.bar(row["symbol"], reaction)
        if not pre_bar or not prev or not reaction_bar or prev["close"] <= 0:
            continue
        if pre_bar["close"] / prev["close"] - 1 >= 0.05:
            continue
        entry = float(pre_bar["close"])
        if past[-1] == 1.0 and float(reaction_bar["open"]) < entry:
            exit_px, why, exit_day = float(reaction_bar["open"]), "red_open", reaction
        else:
            path = market.ahead(row["symbol"], reaction, 16)
            got = search._exit_ratchet(entry, path, 15, 0.07)
            if got is None:
                continue
            exit_px, why, exit_name = got
            exit_day = date.fromisoformat(exit_name)
        spy_entry = market.bar("SPY", pre)
        spy_exit = market.bar("SPY", exit_day)
        if not spy_entry or not spy_exit or spy_entry["close"] <= 0:
            continue
        stock = net_return(entry, exit_px, side_bp)
        spy = float(spy_exit["close"]) / float(spy_entry["close"]) - 1
        pending.append({
            "symbol": row["symbol"],
            "signal_day": pre.isoformat(),
            "entry_day": pre.isoformat(),
            "exit_day": exit_day.isoformat(),
            "week": week_key(pre),
            "why": why,
            "entry_px": entry,
            "exit_px": exit_px,
            "net": stock,
            "spy": spy,
            "excess": stock - spy,
            "sector": sector_etf(sic.get(row["symbol"]), pre, ranges),
        })
    pending.sort(key=lambda row: (row["signal_day"], row["symbol"]))
    open_until: list[tuple[str, str]] = []
    per_week: dict[str, int] = defaultdict(int)
    trades = []
    for row in pending:
        open_until = [(symbol, exit_day) for symbol, exit_day in open_until if exit_day >= row["entry_day"]]
        if per_week[row["week"]] >= 6 or len(open_until) >= 8:
            continue
        if any(symbol == row["symbol"] for symbol, _exit in open_until):
            continue
        trades.append(row)
        open_until.append((row["symbol"], row["exit_day"]))
        per_week[row["week"]] += 1
    return trades


def sector_ranks(market: Market, day: date) -> dict[str, int] | None:
    i = market.index.get(day)
    if i is None or i < 68:
        return None
    moms = []
    for etf in ETFS:
        now = market.bar(etf, market.sessions[i - 5])
        then = market.bar(etf, market.sessions[i - 68])
        if now is None or then is None or then["adj"] <= 0:
            continue
        moms.append((etf, now["adj"] / then["adj"] - 1))
    if len(moms) < 9:
        return None
    moms.sort(key=lambda row: -row[1])
    return {etf: rank for rank, (etf, _mom) in enumerate(moms, start=1)}


def apply_sector_gate(signals: list[dict], market: Market) -> list[dict]:
    kept = []
    for signal in signals:
        ranks = sector_ranks(market, signal["signal_day"])
        etf = signal.get("sector")
        if not ranks or not etf or etf not in ranks:
            continue
        cutoff = 6 if len(ranks) >= 11 else 5
        if ranks[etf] <= cutoff:
            kept.append(signal)
    return kept
