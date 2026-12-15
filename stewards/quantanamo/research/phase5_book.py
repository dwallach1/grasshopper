"""$4,700 core-and-satellite book. The rules are C5.0.json. Cash never goes negative."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

import phase4_engine as engine
from phase4_stats import net_return
from phase4_universe import Membership

START = 4700.0
COST = 0.0008
MAX_LOTS = 8
MAX_WEEK = 6
MAX_DEPLOYED = 0.9


def yoy_series(frames: list[dict], symbols_for_cik: dict[int, list[str]]) -> dict[str, list[tuple[date, float]]]:
    by_cik: dict[int, list[tuple[str, float]]] = defaultdict(list)
    for row in frames:
        if row.get("tag") != "EarningsPerShareDiluted":
            continue
        by_cik[int(row["cik"])].append((row["end"], float(row["val"])))
    out: dict[str, list[tuple[date, float]]] = {}
    for cik, rows in by_cik.items():
        rows = sorted(set(rows))
        series = []
        for i, (end, value) in enumerate(rows):
            if i < 4 or rows[i - 4][1] == 0:
                continue
            change = (value - rows[i - 4][1]) / abs(rows[i - 4][1])
            series.append((date.fromisoformat(end) + timedelta(days=45), change))
        for symbol in symbols_for_cik.get(cik, []):
            out[symbol] = series
    return out


def _latest_yoy(series: list[tuple[date, float]], day: date) -> float | None:
    found = None
    for usable, value in series:
        if usable <= day:
            found = value
        else:
            break
    return found


def candidates(market: engine.Market, membership: Membership, filings: list[dict],
               yoy: dict[str, list[tuple[date, float]]], *, window: tuple[date, date]) -> list[dict]:
    """Eligible bundle events, uncapped. The book applies the lot cap."""
    import search
    pending = []
    seen = set()
    for row in filings:
        if row.get("symbol") == "PLTR" or "2.02" not in (row.get("items") or ""):
            continue
        reaction = engine._reaction(row.get("accepted") or "", market.sessions, market.index)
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
        series = yoy.get(row["symbol"]) or []
        past = [(usable, value) for usable, value in series if usable <= pre]
        beats = [1.0 if value > 0 else 0.0 for _usable, value in past]
        if len(beats) < 6 or sum(beats[-6:]) < 6:
            continue
        pre_bar = market.bar(row["symbol"], pre)
        prev = market.bar(row["symbol"], market.sessions[i - 2])
        reaction_bar = market.bar(row["symbol"], reaction)
        if not pre_bar or not prev or not reaction_bar or prev["close"] <= 0:
            continue
        if pre_bar["close"] / prev["close"] - 1 >= 0.05:
            continue
        entry = float(pre_bar["close"])
        if past[-1][1] > 0 and float(reaction_bar["open"]) < entry:
            exit_px, why, exit_day = float(reaction_bar["open"]), "red_open", reaction
        else:
            path = market.ahead(row["symbol"], reaction, 16)
            got = search._exit_ratchet(entry, path, 15, 0.07)
            if got is None:
                continue
            exit_px, why, exit_name = got
            exit_day = date.fromisoformat(exit_name)
        pending.append({
            "symbol": row["symbol"],
            "signal_day": pre,
            "entry_day": pre,
            "exit_day": exit_day,
            "entry_px": entry,
            "exit_px": float(exit_px),
            "why": why,
            "yoy": past[-1][1],
        })
    pending.sort(key=lambda item: (item["entry_day"], item["symbol"]))
    history: list[tuple[date, float]] = []
    sessions = market.sessions
    index = market.index
    for item in pending:
        i = index[item["signal_day"]]
        floor = sessions[max(0, i - 252)]
        prior = [value for day, value in history if floor <= day < item["signal_day"]]
        item["top_decile"] = False
        if len(prior) >= 30:
            percentile = sum(1 for value in prior if value <= item["yoy"]) / len(prior)
            item["top_decile"] = percentile >= 0.9
        history.append((item["signal_day"], item["yoy"]))
    return pending


def _week(day: date) -> str:
    iso = day.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def _sharpe(equities: list[float]) -> float | None:
    if len(equities) < 3:
        return None
    rets = [equities[i] / equities[i - 1] - 1 for i in range(1, len(equities)) if equities[i - 1] > 0]
    if len(rets) < 3:
        return None
    mean = sum(rets) / len(rets)
    var = sum((value - mean) ** 2 for value in rets) / (len(rets) - 1)
    if var <= 0:
        return None
    return (mean / var ** 0.5) * (252 ** 0.5)


def _cagr(start: float, end: float, days: int) -> float | None:
    if start <= 0 or end <= 0 or days <= 0:
        return None
    return (end / start) ** (365.25 / days) - 1


def _drawdown(equities: list[float]) -> float:
    peak = equities[0]
    worst = 0.0
    for value in equities:
        peak = max(peak, value)
        if peak > 0:
            worst = min(worst, value / peak - 1)
    return worst


def simulate(market: engine.Market, events: list[dict], *, variant: str,
             window: tuple[date, date]) -> dict:
    core = {"A": 1.0, "B": 0.0, "C50": 0.50, "C70": 0.70, "D50": 0.50, "D70": 0.70}[variant]
    decile = variant.startswith("D")
    sessions = [day for day in market.sessions if window[0] <= day <= window[1]]
    if len(sessions) < 2 or "SPY" not in market.bars:
        raise RuntimeError("the window has no SPY path")
    by_day: dict[date, list[dict]] = defaultdict(list)
    for event in events:
        if event["symbol"] == "PLTR":
            continue
        if decile and not event.get("top_decile"):
            continue
        if window[0] <= event["entry_day"] <= window[1]:
            by_day[event["entry_day"]].append(event)
    cash = START
    spy = 0.0
    positions: list[dict] = []
    equities = []
    months: dict[str, float] = {}
    traded = 0.0
    gain_short = 0.0
    gain_long = 0.0
    buys = 0
    week_count: dict[str, int] = defaultdict(int)

    def price(symbol: str, day: date) -> float | None:
        bar = market.bar(symbol, day)
        if bar is None or bar["close"] <= 0:
            return None
        return float(bar["close"])

    def equity(day: date) -> float:
        total = cash + spy * (price("SPY", day) or 0)
        for pos in positions:
            mark = pos["exit_px"] if pos["exit_day"] == day else price(pos["symbol"], day)
            total += pos["shares"] * (mark or pos["entry_px"])
        return total

    def trade_spy(day: date, dollars: float) -> None:
        nonlocal cash, spy, traded
        px = price("SPY", day)
        if px is None or dollars == 0:
            return
        if dollars > 0:
            spend = min(dollars, cash / (1 + COST))
            if spend <= 1:
                return
            shares = spend / px
            cash -= shares * px * (1 + COST)
            spy += shares
            traded += shares * px
        else:
            shares = min(spy, abs(dollars) / px)
            if shares * px <= 1:
                return
            cash += shares * px * (1 - COST)
            spy -= shares
            traded += shares * px

    for n, day in enumerate(sessions):
        still = []
        for pos in positions:
            if pos["exit_day"] == day:
                proceeds = pos["shares"] * pos["exit_px"] * (1 - COST)
                cash += proceeds
                traded += pos["shares"] * pos["exit_px"]
                pnl = proceeds - pos["cost"]
                if pnl > 0:
                    if (day - pos["entry_day"]).days <= 365:
                        gain_short += pnl
                    else:
                        gain_long += pnl
            elif pos["exit_day"] > day:
                still.append(pos)
        positions = still
        marked = equity(day)
        if n == 0 or day.month != sessions[n - 1].month:
            satellite = marked - cash - spy * (price("SPY", day) or 0)
            if variant == "A":
                desired = marked
            else:
                desired = min(core * marked, MAX_DEPLOYED * marked - max(satellite, 0))
            current = spy * (price("SPY", day) or 0)
            trade_spy(day, desired - current)
            marked = equity(day)
        for event in by_day.get(day, []):
            if week_count[_week(day)] >= MAX_WEEK or len(positions) >= MAX_LOTS:
                break
            if any(pos["symbol"] == event["symbol"] for pos in positions):
                continue
            room = MAX_DEPLOYED - core if core < 1 else 0
            if variant == "B":
                room = MAX_DEPLOYED
            if variant == "A":
                break
            lot = marked * room / MAX_LOTS
            px = event["entry_px"]
            if px <= 0 or lot < 1:
                continue
            need = lot * (1 + COST)
            spy_px = price("SPY", day) or 0
            floor = core * marked
            if cash < need and spy_px > 0:
                spare = max(0.0, spy * spy_px - floor)
                trade_spy(day, -min(spare, (need - cash) / (1 - COST)))
            budget = min(lot, cash / (1 + COST))
            if budget < 1:
                continue
            shares = budget / px
            cost = shares * px * (1 + COST)
            if cost > cash + 1e-6:
                continue
            cash -= cost
            traded += shares * px
            buys += 1
            positions.append({
                "symbol": event["symbol"],
                "shares": shares,
                "entry_px": px,
                "entry_day": day,
                "exit_day": event["exit_day"],
                "exit_px": event["exit_px"],
                "cost": cost,
            })
            week_count[_week(day)] += 1
        marked = equity(day)
        if marked < -1e-6 or cash < -1e-4:
            raise RuntimeError(f"cash went negative on {day.isoformat()}")
        equities.append(marked)
        months[f"{day.year}-{day.month:02d}"] = marked
    month_keys = sorted(months)
    month_rets = []
    for i in range(1, len(month_keys)):
        prev = months[month_keys[i - 1]]
        if prev > 0:
            month_rets.append(months[month_keys[i]] / prev - 1)
    end = equities[-1]
    span = (sessions[-1] - sessions[0]).days
    years = max(span / 365.25, 1 / 365.25)
    gains = gain_short + gain_long
    return {
        "variant": variant,
        "start": START,
        "end": end,
        "cagr": _cagr(START, end, span),
        "max_drawdown": _drawdown(equities),
        "sharpe": _sharpe(equities),
        "worst_month": min(month_rets) if month_rets else None,
        "turnover": traded / ((sum(equities) / len(equities)) * years),
        "short_term_gain_share": None if gains <= 0 else gain_short / gains,
        "buys": buys,
        "n_days": len(sessions),
    }
