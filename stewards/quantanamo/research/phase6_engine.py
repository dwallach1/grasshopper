"""High-vol single-stock rules from V6.0. No index fund is bought. Missing bars stay missing."""
from __future__ import annotations

import math
from collections import defaultdict
from datetime import date

import numpy as np

import phase4_engine as engine
from phase4_stats import clustered_t

EXCLUDED = frozenset({
    "PLTR", "SPY", "QQQ", "XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY",
})
START = 4700.0
LOT = 450.0
MAX_LOTS = 8
BASE_COST = 0.0008


def pack(market: engine.Market, symbol: str) -> dict[str, np.ndarray] | None:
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
            if value is not None and value > 0:
                out[key][i] = value
    return out


def side_cost(atr_pct: float) -> float:
    return BASE_COST + min(0.10 * atr_pct, 0.005)


def net_return(entry: float, exit_px: float, atr_pct: float) -> float:
    side = side_cost(atr_pct)
    ratio = exit_px / entry
    return ratio - 1.0 - side - side * ratio


def _rsi2(adj: np.ndarray, i: int) -> float | None:
    if i < 2:
        return None
    moves = [adj[i] - adj[i - 1], adj[i - 1] - adj[i - 2]]
    if not all(np.isfinite(moves)) or min(adj[i], adj[i - 1], adj[i - 2]) <= 0:
        return None
    ups = [max(move, 0.0) for move in moves]
    downs = [max(-move, 0.0) for move in moves]
    down = sum(downs) / 2
    if down == 0:
        return 100.0
    return 100.0 - 100.0 / (1.0 + (sum(ups) / 2) / down)


def _atr(high, low, close, i: int) -> float | None:
    if i < 14:
        return None
    ranges = []
    for j in range(i - 13, i + 1):
        if not all(np.isfinite([high[j], low[j], close[j], close[j - 1]])):
            return None
        ranges.append(max(high[j] - low[j], abs(high[j] - close[j - 1]), abs(low[j] - close[j - 1])))
    return sum(ranges) / 14


def _vol(adj, i: int) -> float | None:
    if i < 20:
        return None
    window = adj[i - 20:i + 1]
    if np.isfinite(window).sum() < 21 or np.min(window) <= 0:
        return None
    rets = window[1:] / window[:-1] - 1
    if not np.isfinite(rets).all():
        return None
    return float(rets.std(ddof=1))


def earnings_days(filings: list[dict], market: engine.Market) -> dict[str, set[date]]:
    found: dict[str, set[date]] = defaultdict(set)
    for row in filings:
        if row.get("symbol") in EXCLUDED or "2.02" not in (row.get("items") or ""):
            continue
        session = engine._reaction(row.get("accepted") or "", market.sessions, market.index)
        if session is not None:
            found[row["symbol"]].add(session)
    return found


def top_vol_by_day(market, members_on, arrays) -> dict[date, set[str]]:
    out = {}
    for i, day in enumerate(market.sessions):
        members = members_on(day)
        scored = []
        for symbol in members:
            arr = arrays.get(symbol)
            if arr is None:
                continue
            vol = _vol(arr["adj"], i)
            if vol is not None:
                scored.append((vol, symbol))
        if len(scored) < 50:
            continue
        scored.sort()
        cut = int(0.8 * len(scored))
        out[day] = {symbol for _vol, symbol in scored[cut:]}
    return out


def _close_path(arr, start: int, hold: int) -> list[tuple[int, float]] | None:
    path = []
    for j in range(start, start + hold + 1):
        if j >= len(arr["close"]) or not np.isfinite(arr["close"][j]):
            return None
        path.append((j, float(arr["close"][j])))
    return path


def exit_line(closes: list[float], *, hold: int) -> tuple[float, str, int] | None:
    """closes[0] is the entry close. A later close at or under 93% of entry exits at that close."""
    entry = closes[0]
    for i, close in enumerate(closes[1:], start=1):
        if close <= entry * 0.93:
            return close, "line", i
        if i == hold:
            return close, "time", i
    return None


def exit_trail(closes: list[float], *, hold: int) -> tuple[float, str, int] | None:
    entry = closes[0]
    peak = entry
    for i, close in enumerate(closes[1:], start=1):
        if close <= peak * 0.93:
            return close, "trail", i
        peak = max(peak, close)
        if i == hold:
            return close, "time", i
    return None


def exit_ma(closes: list[float], *, hold: int) -> tuple[float, str, int] | None:
    entry = closes[0]
    for i, close in enumerate(closes[1:], start=1):
        if close <= entry * 0.93:
            return close, "line", i
        if i >= 4:
            window = closes[i - 4:i + 1]
            if close > sum(window) / 5:
                return close, "ma", i
        if i == hold:
            return close, "time", i
    return None


def exit_ratchet(closes: list[float], *, hold: int) -> tuple[float, str, int] | None:
    """Daily closes only. Half is sold at the first close that is up 20%, not at an unseen print."""
    entry = closes[0]
    line = entry * 0.93
    peak = entry
    half = None
    for i, close in enumerate(closes[1:], start=1):
        if close <= line:
            price = close if half is None else (half + close) / 2
            return price, "line", i
        if close > peak:
            peak = close
        if peak / entry - 1 >= 0.08:
            line = max(line, entry)
        if peak / entry - 1 >= 0.12:
            line = max(line, peak * 0.93)
        if half is None and close >= entry * 1.20:
            half = close
        if i == hold:
            last = close if half is None else (half + close) / 2
            return last, "time", i
    return None


def _finish(symbol, day, entry, exit_px, why, hold_i, atr_pct, strength, sessions) -> dict | None:
    if entry <= 0 or exit_px <= 0 or atr_pct is None:
        return None
    exit_i = None
    return {
        "symbol": symbol,
        "entry_day": day,
        "exit_day": sessions[sessions.index(day) + hold_i] if False else None,
        "entry_px": entry,
        "exit_px": exit_px,
        "why": why,
        "atr_pct": atr_pct,
        "strength": strength,
        "hold_i": hold_i,
        "net": net_return(entry, exit_px, atr_pct),
    }


def build_signals(market, arrays, earnings, top, members_on) -> dict[str, list[dict]]:
    sessions = market.sessions
    index = market.index
    spy = arrays.get("SPY")
    rules = {name: [] for name in ("V1", "V2", "V3", "V4", "V5")}
    v2_history: list[tuple[date, float]] = []
    raw_v2 = []
    for i, day in enumerate(sessions):
        hot = top.get(day)
        if not hot or spy is None:
            continue
        for symbol in hot:
            if symbol in EXCLUDED or symbol not in members_on(day):
                continue
            arr = arrays.get(symbol)
            if arr is None or i < 252 or not np.isfinite(arr["close"][i]):
                continue
            atr = _atr(arr["high"], arr["low"], arr["close"], i)
            if atr is None or arr["close"][i] <= 0:
                continue
            atr_pct = atr / float(arr["close"][i])
            # V1
            if day in earnings.get(symbol, set()) and i >= 21 and np.isfinite(arr["open"][i]) and np.isfinite(arr["close"][i - 1]):
                gap = arr["open"][i] / arr["close"][i - 1] - 1
                base = arr["volume"][i - 20:i]
                span = arr["high"][i] - arr["low"][i]
                if (
                    gap >= 0.04 and np.isfinite(base).sum() == 20 and np.mean(base) > 0
                    and arr["volume"][i] >= 3 * np.mean(base) and span > 0
                    and (arr["close"][i] - arr["low"][i]) / span >= 0.75
                ):
                    path = _close_path(arr, i, 5)
                    got = None if path is None else exit_line([px for _j, px in path], hold=5)
                    if got:
                        rules["V1"].append(_signal(symbol, day, sessions, i, float(arr["close"][i]), got, atr_pct, float(gap)))
            # V3
            ma = arr["adj"][i - 199:i + 1]
            rsi = _rsi2(arr["adj"], i)
            rets = []
            if i >= 3 and np.isfinite(arr["adj"][i - 3:i + 1]).all() and arr["adj"][i - 3] > 0:
                rets = [arr["adj"][j] / arr["adj"][j - 1] - 1 for j in range(i - 2, i + 1)]
            down3 = len(rets) == 3 and all(value < 0 for value in rets) and sum(rets) <= -0.08
            if np.isfinite(ma).sum() == 200 and arr["adj"][i] > float(np.mean(ma)) and ((rsi is not None and rsi < 5) or down3):
                path = _close_path(arr, i, 5)
                got = None if path is None else exit_ma([px for _j, px in path], hold=5)
                if got:
                    rules["V3"].append(_signal(symbol, day, sessions, i, float(arr["close"][i]), got, atr_pct, -sum(rets or [0.0])))
            # V4
            prior_high = arr["high"][i - 252:i]
            base_vol = arr["volume"][i - 20:i]
            if (
                np.isfinite(prior_high).sum() >= 200 and arr["close"][i] >= np.nanmax(prior_high)
                and np.isfinite(base_vol).sum() == 20 and np.mean(base_vol) > 0
                and arr["volume"][i] >= 2 * np.mean(base_vol)
            ):
                path = _close_path(arr, i, 10)
                got = None if path is None else exit_trail([px for _j, px in path], hold=10)
                if got:
                    rules["V4"].append(_signal(symbol, day, sessions, i, float(arr["close"][i]), got, atr_pct, float(arr["volume"][i] / np.mean(base_vol))))
        # V2 events whose day 2 is today. The decile is among all earnings, not only the hot names.
        for symbol, days in earnings.items():
            if symbol in EXCLUDED:
                continue
            arr = arrays.get(symbol)
            if arr is None or i < 2:
                continue
            day0 = sessions[i - 2]
            if day0 not in days or not np.isfinite(arr["close"][i]) or not np.isfinite(arr["close"][i - 3]):
                continue
            if not np.isfinite(spy["close"][i]) or not np.isfinite(spy["close"][i - 3]) or spy["close"][i - 3] <= 0:
                continue
            abnormal = (arr["close"][i] / arr["close"][i - 3] - 1) - (spy["close"][i] / spy["close"][i - 3] - 1)
            raw_v2.append((day, symbol, float(abnormal), i))
    raw_v2.sort()
    for day, symbol, abnormal, i in raw_v2:
        floor_i = max(0, i - 252)
        prior = [value for past_day, value in v2_history if index[past_day] >= floor_i and past_day < day]
        take = False
        if len(prior) >= 30:
            take = sum(1 for value in prior if value <= abnormal) / len(prior) >= 0.9
        v2_history.append((day, abnormal))
        if not take or symbol not in (top.get(day) or set()):
            continue
        arr = arrays[symbol]
        atr = _atr(arr["high"], arr["low"], arr["close"], i)
        if atr is None:
            continue
        path = _close_path(arr, i, 10)
        got = None if path is None else exit_line([px for _j, px in path], hold=10)
        if got:
            rules["V2"].append(_signal(symbol, day, sessions, i, float(arr["close"][i]), got, atr / float(arr["close"][i]), abnormal))
    by_key = defaultdict(list)
    for name in ("V1", "V2", "V3", "V4"):
        for row in rules[name]:
            by_key[(row["symbol"], row["entry_day"])].append(row)
    for (symbol, day), group in by_key.items():
        if len(group) < 2:
            continue
        i = index[day]
        arr = arrays[symbol]
        atr = _atr(arr["high"], arr["low"], arr["close"], i)
        path = _close_path(arr, i, 5)
        got = None if path is None or atr is None else exit_line([px for _j, px in path], hold=5)
        if got:
            gap = max(row["strength"] for row in group)
            rules["V5"].append(_signal(symbol, day, sessions, i, float(arr["close"][i]), got, atr / float(arr["close"][i]), len(group) * 10 + gap))
    for rows in rules.values():
        rows.sort(key=lambda row: (row["entry_day"], -row["strength"], row["symbol"]))
    return rules


def attach_excess(rows: list[dict], arrays, top: dict[date, set[str]], index: dict[date, int]) -> None:
    for row in rows:
        start = index[row["entry_day"]]
        stop = index[row["exit_day"]]
        rets = []
        for symbol in top.get(row["entry_day"]) or ():
            arr = arrays.get(symbol)
            if arr is None or arr["close"][start] <= 0:
                continue
            if np.isfinite(arr["close"][start]) and np.isfinite(arr["close"][stop]):
                rets.append(float(arr["close"][stop] / arr["close"][start] - 1))
        if len(rets) < 20:
            row["baseline"] = None
            row["excess"] = None
        else:
            row["baseline"] = sum(rets) / len(rets)
            row["excess"] = row["net"] - row["baseline"]


def run_book(rows: list[dict], market: engine.Market, window: tuple[date, date]) -> dict:
    """$450 starters, eight lots, cash only. No index fund is bought."""
    sessions = [day for day in market.sessions if window[0] <= day <= window[1]]
    by_day = defaultdict(list)
    for row in rows:
        if row["symbol"] in EXCLUDED:
            continue
        if window[0] <= row["entry_day"] <= window[1]:
            by_day[row["entry_day"]].append(row)
    cash = START
    positions = []
    equities = []
    taken = []
    for day in sessions:
        still = []
        for pos in positions:
            if pos["exit_day"] == day:
                side = side_cost(pos["atr_pct"])
                cash += pos["shares"] * pos["exit_px"] * (1 - side)
            elif pos["exit_day"] > day:
                still.append(pos)
        positions = still
        for event in sorted(by_day.get(day, []), key=lambda item: (-item["strength"], item["symbol"])):
            if len(positions) >= MAX_LOTS or any(pos["symbol"] == event["symbol"] for pos in positions):
                continue
            side = side_cost(event["atr_pct"])
            shares = LOT / event["entry_px"]
            debit = shares * event["entry_px"] * (1 + side)
            if debit > cash:
                continue
            cash -= debit
            positions.append({**event, "shares": shares})
            taken.append(event)
        marked = cash
        for pos in positions:
            bar = market.bar(pos["symbol"], day)
            mark = pos["exit_px"] if pos["exit_day"] == day else (bar["close"] if bar else pos["entry_px"])
            marked += pos["shares"] * mark
        if cash < -1e-4:
            raise RuntimeError(f"cash went negative on {day.isoformat()}")
        equities.append(marked)
    span = (sessions[-1] - sessions[0]).days if len(sessions) > 1 else 0
    peak = equities[0]
    worst = 0.0
    for value in equities:
        peak = max(peak, value)
        worst = min(worst, value / peak - 1)
    cagr = None if span <= 0 or equities[-1] <= 0 else (equities[-1] / START) ** (365.25 / span) - 1
    return {"trades": taken, "end": equities[-1], "cagr": cagr, "max_drawdown": worst, "n_days": len(sessions)}


def profit_factor(values: list[float]) -> float | None:
    wins = sum(value for value in values if value > 0)
    losses = sum(value for value in values if value < 0)
    if losses == 0:
        return None
    return wins / abs(losses)


def summarize_trades(rows: list[dict]) -> dict:
    usable = [row for row in rows if row.get("excess") is not None]
    nets = [row["net"] for row in rows]
    excess = [row["excess"] for row in usable]
    weeks = [f"{row['entry_day'].isocalendar().year}-W{row['entry_day'].isocalendar().week:02d}" for row in usable]
    ordered = sorted(usable, key=lambda row: row["excess"])
    drop_n = math.ceil(0.02 * len(ordered))
    kept = ordered[:-drop_n] if drop_n else ordered
    kept_excess = [row["excess"] for row in kept]
    return {
        "n": len(rows),
        "n_excess": len(usable),
        "mean_net": None if not nets else sum(nets) / len(nets),
        "median_net": _median(nets),
        "mean_excess": None if not excess else sum(excess) / len(excess),
        "mean_excess_drop_top2pct": None if not kept_excess else sum(kept_excess) / len(kept_excess),
        "t": clustered_t(excess, weeks),
        "profit_factor": profit_factor(nets),
    }


def _median(values: list[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[mid]
    return (ordered[mid - 1] + ordered[mid]) / 2


def passes(summary: dict, drawdown: float, *, require_t: bool) -> bool:
    if summary["mean_excess"] is None or summary["mean_excess"] <= 0:
        return False
    if summary["mean_excess_drop_top2pct"] is None or summary["mean_excess_drop_top2pct"] <= 0:
        return False
    median_ok = summary["median_net"] is not None and summary["median_net"] > 0
    factor_ok = summary["profit_factor"] is not None and summary["profit_factor"] >= 1.3
    if not (median_ok or factor_ok):
        return False
    if drawdown < -0.35:
        return False
    if require_t and (summary["t"] is None or summary["t"] < 2):
        return False
    return True


def _signal(symbol, day, sessions, i, entry, got, atr_pct, strength) -> dict:
    exit_px, why, hold_i = got
    return {
        "symbol": symbol,
        "entry_day": day,
        "exit_day": sessions[i + hold_i],
        "entry_px": float(entry),
        "exit_px": float(exit_px),
        "why": why,
        "atr_pct": float(atr_pct),
        "strength": float(strength),
        "net": net_return(float(entry), float(exit_px), float(atr_pct)),
    }
