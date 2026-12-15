"""Pre-registered summaries. The numeric gates are the ones written in prereg/*.json."""
from __future__ import annotations

import math
from collections import defaultdict


def net_return(entry: float, exit_px: float, side_bp: float) -> float:
    ratio = exit_px / entry
    cost = side_bp / 10000.0
    return ratio - 1.0 - cost - cost * ratio


def clustered_t(values: list[float], weeks: list[str]) -> float | None:
    n = len(values)
    if n < 3 or len(values) != len(weeks):
        return None
    mu = sum(values) / n
    groups: dict[str, list[float]] = defaultdict(list)
    for value, week in zip(values, weeks):
        groups[week].append(value)
    g = len(groups)
    if g < 2:
        return None
    score = 0.0
    for members in groups.values():
        score += (sum(member - mu for member in members)) ** 2
    var = (g / (g - 1)) * score / (n * n)
    if var <= 0:
        return None
    return mu / math.sqrt(var)


def _mean(values: list[float]) -> float | None:
    if not values:
        return None
    return sum(values) / len(values)


def _median(values: list[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[mid]
    return (ordered[mid - 1] + ordered[mid]) / 2


def summarize(trades: list[dict], *, field: str = "excess") -> dict:
    values = [float(row[field]) for row in trades if row.get(field) is not None]
    weeks = [row["week"] for row in trades if row.get(field) is not None]
    ordered = sorted(values, reverse=True)
    dropped = ordered[2:] if len(ordered) > 2 else []
    by_year: dict[str, list[float]] = defaultdict(list)
    for row, value in zip((row for row in trades if row.get(field) is not None), values):
        by_year[str(row["signal_day"])[:4]].append(value)
    return {
        "n": len(values),
        "mean": _mean(values),
        "median": _median(values),
        "hit": None if not values else sum(1 for value in values if value > 0) / len(values),
        "mean_ex_top2": _mean(dropped) if len(ordered) > 2 else None,
        "t": clustered_t(values, weeks),
        "by_year": {year: _mean(items) for year, items in sorted(by_year.items())},
    }


def sleeve_dev_gate(summary: dict, *, beat_placebo: bool = True) -> bool:
    """The development gate in R1.0, I1.0 and P1.0. Written before the run."""
    if summary["n"] < 40 or summary["mean"] is None or summary["median"] is None:
        return False
    if summary["mean"] <= 0 or summary["median"] < 0:
        return False
    if summary["mean_ex_top2"] is None or summary["mean_ex_top2"] <= 0:
        return False
    return beat_placebo


def go_live(summary: dict, summary_2x: dict, *, subperiods: dict, ex_2020: float | None,
            ew_mean: float | None, extra: bool = True) -> dict:
    """Section 5.3. Every item has to hold. S&P 400 confirmation only."""
    checks = {
        "mean_1x": summary["mean"] is not None and summary["mean"] >= 0.003,
        "mean_2x": summary_2x["mean"] is not None and summary_2x["mean"] > 0,
        "t": summary["t"] is not None and summary["t"] >= 3,
        "median": summary["median"] is not None and summary["median"] >= 0,
        "ex_top2": summary["mean_ex_top2"] is not None and summary["mean_ex_top2"] > 0,
        "subperiods": sum(1 for value in subperiods.values() if value is not None and value > 0) >= 2,
        "ex_2020": ex_2020 is not None and ex_2020 > 0,
        "spy": summary["mean"] is not None and summary["mean"] > 0,
        "equal_weight": ew_mean is not None and ew_mean > 0,
        "extra": extra,
    }
    checks["pass"] = all(checks.values())
    return checks


def bootstrap_diff(gated: list[dict], ungated: list[dict], *, draws: int = 1000, seed: int = 1) -> dict | None:
    """90% paired bootstrap of weekly mean excess, gated minus ungated."""
    import numpy as np

    def weekly(trades: list[dict]) -> dict[str, float]:
        buckets: dict[str, list[float]] = defaultdict(list)
        for row in trades:
            if row.get("excess") is None:
                continue
            buckets[row["week"]].append(float(row["excess"]))
        return {week: sum(values) / len(values) for week, values in buckets.items()}

    left, right = weekly(gated), weekly(ungated)
    weeks = sorted(set(left) & set(right))
    if len(weeks) < 20:
        return None
    diffs = [left[week] - right[week] for week in weeks]
    rng = np.random.default_rng(seed)
    means = []
    base = diffs
    for _ in range(draws):
        pick = rng.choice(base, size=len(base), replace=True)
        means.append(float(pick.mean()))
    means.sort()
    lo = means[int(0.05 * (draws - 1))]
    hi = means[int(0.95 * (draws - 1))]
    return {
        "n_weeks": len(weeks),
        "mean": sum(diffs) / len(diffs),
        "lo90": lo,
        "hi90": hi,
        "above_zero": lo > 0,
    }
