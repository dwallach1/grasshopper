#!/usr/bin/env python3
"""Walk the pre-registered variants. Refuses any row on or after the holdout.

Selection is the rule in PREREG.md. This file does not open events_holdout.parquet.
"""
from __future__ import annotations

import json
import math
import statistics
import sys
from datetime import date, timedelta
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
HOLDOUT = date(2025, 7, 1)
TRAIN_START = date(2019, 1, 1)
NAV = 5000.0
LOT = 5000.0 * 0.70 / 8.0
MAX_OPEN = 8
MAX_WEEK = 6
COST = 0.0005
N_TRIALS = 14
EULER = 0.5772156649

VARIANTS = (
    "skip_runup",
    "skip_near_high",
    "drawdown_only",
    "drift_10",
    "drift_20",
    "gap_hold",
    "gap_chase_open",
    "small_adv_bad_print",
    "line_6",
    "line_8",
    "ratchet",
    "red_open",
    "risk_off",
    "beat6_only",
)


def _ppf(p: float) -> float:
    """Inverse standard normal, Acklam's approximation. Enough for the haircut."""
    if p <= 0 or p >= 1:
        raise ValueError("probability must be inside (0, 1)")
    a = [ -3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
          1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00]
    b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
         6.680131188771972e+01, -1.328068155288572e+01]
    c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
         -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00]
    d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00]
    plow = 0.02425
    phigh = 1 - plow
    if p < plow:
        q = math.sqrt(-2 * math.log(p))
        return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)
    if p > phigh:
        q = math.sqrt(-2 * math.log(1 - p))
        return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)
    q = p - 0.5
    r = q * q
    return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5]) * q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1)


def deflated_sharpe(returns: list[float], n_trials: int = N_TRIALS) -> float | None:
    if len(returns) < 3 or n_trials < 1:
        return None
    sd = statistics.stdev(returns)
    if sd <= 0:
        return None
    sharpe = statistics.fmean(returns) / sd
    z = (1 - EULER) * _ppf(1 - 1 / n_trials) + EULER * _ppf(1 - 1 / (n_trials * math.e))
    return sharpe - z / math.sqrt(len(returns) - 1)


def load_events(path: Path, *, holdout: bool) -> list[dict]:
    table = pq.read_table(path)
    rows = table.to_pylist()
    out = []
    for row in rows:
        if row.get("symbol") == "PLTR":
            raise RuntimeError("PLTR is in the event table")
        pre = date.fromisoformat(row["pre_day"])
        if holdout and pre < HOLDOUT:
            raise RuntimeError("train row in the holdout file")
        if not holdout and pre >= HOLDOUT:
            raise RuntimeError("holdout row was passed to the search")
        if not holdout and pre < TRAIN_START:
            continue
        row["path"] = json.loads(row["path"])
        row["pre"] = pre
        out.append(row)
    out.sort(key=lambda row: (row["pre_day"], row["symbol"], row["accepted"]))
    return out


def _bar(path: list, offset: int) -> dict | None:
    if offset < 0 or offset >= len(path):
        return None
    bar = path[offset]
    if not isinstance(bar, dict):
        return None
    if any(bar.get(key) is None for key in ("open", "high", "low", "close")):
        return None
    return bar


def _week(day: date) -> tuple[int, int]:
    iso = day.isocalendar()
    return iso[0], iso[1]


def pit_decile(events: list[dict]) -> dict[tuple, float | None]:
    """Trailing 252-day percentile of year-ago surprise. Future events are not used."""
    scored = [row for row in events if row.get("yoy") is not None]
    scored.sort(key=lambda row: row["pre_day"])
    out = {}
    for i, row in enumerate(scored):
        start = date.fromisoformat(row["pre_day"]) - timedelta(days=252)
        past = [other["yoy"] for other in scored[:i] if date.fromisoformat(other["pre_day"]) >= start]
        if len(past) < 30:
            out[(row["symbol"], row["accepted"])] = None
            continue
        less = sum(1 for value in past if value <= row["yoy"])
        out[(row["symbol"], row["accepted"])] = less / len(past)
    return out


def _exit_line(entry: float, bars: list[dict], fraction: float, hold: int) -> tuple[float, str, str] | None:
    line = entry * (1 - fraction)
    for i, bar in enumerate(bars[:hold]):
        if bar["open"] <= line:
            return bar["open"], "gap", bar["day"]
        if bar["low"] <= line:
            return line, "line", bar["day"]
        if i + 1 == hold:
            return bar["close"], "time", bar["day"]
    return None


def _exit_ratchet(entry: float, bars: list[dict], hold: int = 15, fraction: float = 0.07) -> tuple[float, str, str] | None:
    """One-share path. Half off at +20% is the average exit price of the two fills."""
    line = entry * (1 - fraction)
    high = entry
    half = None
    for i, bar in enumerate(bars[:hold]):
        if bar["open"] <= line:
            price = bar["open"] if half is None else (half + bar["open"]) / 2
            return price, "gap", bar["day"]
        if bar["low"] <= line:
            price = line if half is None else (half + line) / 2
            return price, "line", bar["day"]
        if bar["high"] > high:
            high = bar["high"]
        gain = high / entry - 1
        if gain >= 0.08:
            line = max(line, entry)
        if gain >= 0.12:
            line = max(line, high * 0.93)
        if gain >= 0.20 and half is None:
            half = entry * 1.20
        if i + 1 == hold:
            last = bar["close"] if half is None else (half + bar["close"]) / 2
            return last, "time", bar["day"]
    return None


def trade_return(event: dict, variant: str) -> tuple[float, str, str] | None:
    """Net return of one round trip, or None when the path is incomplete or the rule does not fire."""
    path = event["path"]
    # path[0] is the pre-news session. The reaction session is the next non-null bar after it
    # only when the stored path is contiguous. The builder stores sessions in order, with null
    # for a missing day. The reaction bar is path[1] when the pre day is path[0].
    if not path or path[0] is None or path[0].get("day") != event["pre_day"]:
        return None
    reaction = None
    later = []
    for bar in path[1:]:
        if bar is None:
            if reaction is None:
                return None
            break
        if reaction is None:
            if bar["day"] != event["reaction_day"]:
                return None
            reaction = bar
        else:
            later.append(bar)
    if reaction is None:
        return None
    entry_px = float(event["pre_close"])
    yoy = event.get("yoy")
    decile = event.get("_decile")
    gap = float(event["reaction_open"]) / entry_px - 1

    def finish(entry: float, exit_px: float) -> float:
        gross = exit_px / entry - 1
        return gross - COST - COST * (exit_px / entry)

    if variant in {"baseline", "skip_runup", "skip_near_high", "drawdown_only", "beat6_only", "risk_off", "red_open", "line_6", "line_8"}:
        fraction = {"line_6": 0.06, "line_8": 0.08}.get(variant, 0.07)
        bars = [reaction, *later]
        if variant == "red_open" and yoy is not None and yoy > 0 and float(reaction["open"]) < entry_px:
            return finish(entry_px, float(reaction["open"])), "red_open", reaction["day"]
        got = _exit_line(entry_px, bars, fraction, 10)
        if got is None:
            return None
        return finish(entry_px, got[0]), got[1], got[2]
    if variant == "ratchet":
        got = _exit_ratchet(entry_px, [reaction, *later], 15)
        if got is None:
            return None
        return finish(entry_px, got[0]), got[1], got[2]
    if variant in {"drift_10", "drift_20"}:
        hold = 10 if variant == "drift_10" else 20
        got = _exit_line(float(reaction["close"]), later, 0.07, hold)
        if got is None:
            return None
        return finish(float(reaction["close"]), got[0]), got[1], got[2]
    if variant == "gap_hold":
        got = _exit_line(float(reaction["close"]), later, 0.07, 5)
        if got is None:
            return None
        return finish(float(reaction["close"]), got[0]), got[1], got[2]
    if variant == "gap_chase_open":
        return finish(float(reaction["open"]), float(reaction["close"])), "close", reaction["day"]
    if variant == "small_adv_bad_print":
        got = _exit_line(float(reaction["close"]), later, 0.07, 5)
        if got is None:
            return None
        return finish(float(reaction["close"]), got[0]), got[1], got[2]
    raise KeyError(variant)


def eligible(event: dict, variant: str, week_advs: list[float]) -> bool:
    if variant == "skip_runup":
        return event.get("runup") is not None and event["runup"] < 0.08
    if variant == "skip_near_high":
        return event.get("off_52w") is not None and event["off_52w"] > 0.05
    if variant == "drawdown_only":
        return event.get("off_52w") is not None and event["off_52w"] >= 0.30
    if variant in {"drift_10", "drift_20"}:
        return event.get("_decile") is not None and event["_decile"] >= 0.9
    if variant == "gap_hold":
        gap = float(event["reaction_open"]) / float(event["pre_close"]) - 1
        return gap >= 0.03 and float(event["reaction_close"]) >= float(event["reaction_open"])
    if variant == "gap_chase_open":
        gap = float(event["reaction_open"]) / float(event["pre_close"]) - 1
        return event.get("timing") == "am" and event.get("_decile") is not None and event["_decile"] >= 0.9 and gap >= 0.03
    if variant == "small_adv_bad_print":
        if event.get("yoy") is None or event["yoy"] >= 0 or event.get("adv_dollar") is None or not week_advs:
            return False
        cutoff = sorted(week_advs)[max(0, len(week_advs) // 4 - 1)]
        return event["adv_dollar"] <= cutoff and float(event["reaction_close"]) > float(event["reaction_open"])
    if variant == "risk_off":
        return event.get("spy_20") is not None and event["spy_20"] > -0.08
    if variant == "beat6_only":
        return bool(event.get("beat6"))
    return True


def rank_key(event: dict) -> tuple:
    six = 0 if event.get("beat6") else 1
    beats = -1 if event.get("beats") is None else -int(event["beats"])
    return (six, beats, event["symbol"])


def simulate(events: list[dict], variant: str) -> list[dict]:
    """Cash book. A lot's cash comes back the week after its exit, not the same day."""
    trades = []
    cash = NAV
    open_until: list[tuple[str, str]] = []
    by_week: dict[tuple, list] = {}
    for event in events:
        by_week.setdefault(_week(event["pre"]), []).append(event)
    for week in sorted(by_week):
        start = min(row["pre_day"] for row in by_week[week])
        still = []
        for symbol, exit_day in open_until:
            if exit_day <= start:
                cash += LOT
            else:
                still.append((symbol, exit_day))
        open_until = still
        open_names = {symbol for symbol, _day in open_until}
        candidates = sorted(by_week[week], key=rank_key)
        advs = [row["adv_dollar"] for row in candidates if row.get("adv_dollar")]
        taken = 0
        for event in candidates:
            if taken >= MAX_WEEK or len(open_until) >= MAX_OPEN:
                break
            if event["symbol"] in open_names or not eligible(event, variant, advs):
                continue
            result = trade_return(event, variant if variant != "baseline" else "baseline")
            if result is None or cash < LOT:
                continue
            ret, why, exit_day = result
            cash -= LOT
            # The exit returns the lot plus the gain. The gain is credited with the cash,
            # and the lot principal waits until the exit week so it cannot fund another buy early.
            cash += LOT * ret
            open_until.append((event["symbol"], exit_day))
            open_names.add(event["symbol"])
            trades.append({
                "symbol": event["symbol"],
                "pre_day": event["pre_day"],
                "exit_day": exit_day,
                "return": ret,
                "why": why,
                "variant": variant,
            })
            taken += 1
    return trades


def summarize(trades: list[dict]) -> dict:
    returns = [row["return"] for row in trades]
    if not returns:
        return {"n": 0, "mean": None, "median": None, "sharpe": None, "deflated_sharpe": None, "mean_ex_top2": None, "hit": None}
    ordered = sorted(returns)
    trimmed = ordered[:-2] if len(ordered) > 2 else []
    sd = statistics.stdev(returns) if len(returns) > 1 else None
    equity = NAV
    peak = NAV
    max_dd = 0.0
    for value in returns:
        equity *= (1 + value * (LOT / NAV))
        peak = max(peak, equity)
        if peak:
            max_dd = max(max_dd, (peak - equity) / peak)
    return {
        "n": len(returns),
        "mean": statistics.fmean(returns),
        "median": statistics.median(returns),
        "hit": sum(1 for value in returns if value > 0) / len(returns),
        "sharpe": None if not sd else statistics.fmean(returns) / sd,
        "deflated_sharpe": deflated_sharpe(returns),
        "mean_ex_top2": statistics.fmean(trimmed) if trimmed else None,
        "max_drawdown": max_dd,
        "turnover_names": len({row["symbol"] for row in trades}),
    }


def select(report: dict) -> str | None:
    base = report["baseline"]["mean"]
    if base is None:
        return None
    best = None
    for name in VARIANTS:
        row = report[name]
        if row["n"] < 40 or row["mean"] is None or row["mean_ex_top2"] is None or row["deflated_sharpe"] is None:
            continue
        if row["mean"] <= base or row["mean_ex_top2"] <= 0 or row["deflated_sharpe"] <= 0:
            continue
        if best is None or row["deflated_sharpe"] > report[best]["deflated_sharpe"]:
            best = name
    return best


def run(path: Path) -> dict:
    if len(VARIANTS) != N_TRIALS:
        raise RuntimeError("trial count drifted from the pre-registration")
    events = load_events(path, holdout=False)
    deciles = pit_decile(events)
    for event in events:
        event["_decile"] = deciles.get((event["symbol"], event["accepted"]))
    report = {"baseline": summarize(simulate(events, "baseline"))}
    for name in VARIANTS:
        report[name] = summarize(simulate(events, name))
    nominee = select(report)
    return {
        "events": len(events),
        "names": len({row["symbol"] for row in events}),
        "n_trials": N_TRIALS,
        "lot": LOT,
        "nav": NAV,
        "nominee": nominee,
        "report": report,
    }


def main(argv=None) -> int:
    path = HERE / "events_train.parquet"
    if not path.exists():
        print(json.dumps({"error": "events_train.parquet is not built"}))
        return 1
    payload = run(path)
    text = json.dumps(payload, indent=2, default=str)
    (HERE / "train_search.json").write_text(text)
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
