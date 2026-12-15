# Phase 4

Four specs from `docs/edge/EDGE_RESEARCH.md` were frozen in `research/prereg/` before this run. The development gate is in each file. None cleared it. The S&P 400 confirmation window, 2019 through 2026-12-14, was not opened. `prereg/LOOKS.md` still says no confirmation look has been taken. Live rank stays `live` and the live exit stays `structural`. Nothing is added to the paper book. `phase4_survivors.json` is empty, and `phase4_forward.py` records nothing until a spec has survived.

Costs are 8 bp per side on S&P 500 names, about 16 bp round trip, and the same book is also scored at 16 bp per side. Caps are the spec caps, which are inside the 8-lot and 6-entry book. A missing price, sector, or fundamental skips the name.

## Development, S&P 500, 2010–2018

Excess is the round trip after cost minus SPY over the same window. Sharpe-style t is clustered by signal week and is not annualized.

| Spec | Arm | Trades | Mean excess | Median | Hit | Mean ex top 2 | t | At 2x cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1.0 | volratio (chosen) | 994 | +0.038% | +0.109% | 51.5% | −0.014% | 0.30 | −0.122% |
| R1.0 | no volume filter | 1,028 | −0.012% | +0.021% | 50.4% | −0.062% | −0.10 | −0.172% |
| I1.0 | cluster or large officer | 283 | −0.234% | −0.149% | 47.7% | −0.357% | −0.87 | −0.394% |
| P1.0 | habitual grower | 322 | −0.236% | −0.242% | 48.8% | −0.312% | −1.34 | −0.396% |
| Live bundle | phase-3 owner rules, for the S1 gate | 800 | −0.317% | −1.068% |  |  | −1.64 |  |

The development gate asked for a positive mean, a non-negative median, and a positive mean after dropping the two best trades, with at least 40 round trips. R1's chosen arm has a positive mean and median, and then fails: dropping the two best trades leaves −0.014%, and doubling the cost leaves −0.122%. I1 and P1 are negative on the mean and the median. I1's own-stock placebo, shifted 180 trading days, lost less than the real window (−0.060% versus −0.234%). P1's habitual growers lost more, uncapped, than the same entry on names that were not habitual (−0.158% versus −0.138%).

![Development mean excess](phase4_dev.svg)

S1 is a gate, not a sleeve. Gated minus ungated weekly mean excess:

| Sleeve | Gated trades | 90% interval for the difference |
| --- | --- | --- |
| R1 volratio | 834 | −0.454% to −0.055% (entirely below zero) |
| I1 | 164 | −0.189% to +0.586% |
| P1 | 272 | −0.413% to +0.351% |
| Live bundle | 486 | −0.286% to +0.223% |

The interval had to lie entirely above zero. It does not, for any sleeve. On R1 the gate made the book worse.

## Go-live gate

Section 5.3 is a confirmation test. It was not run. These are the eight checks, scored against the confirmation set that was not opened:

| Check | Result |
| --- | --- |
| Net mean excess ≥ 0.30% after 1x cost and > 0 after 2x cost | Not run |
| t ≥ 3 clustered by week | Not run |
| Median ≥ 0 and mean ex top 2 > 0 | Not run |
| Two of three confirmation sub-periods positive, and ex-2020 > 0 | Not run |
| Beats SPY and the equal-weight universe | Not run |
| I1 placebo worse than the real window; P1 habitual better than the rest; S1 interval above zero | Not run, and the development versions of those comparisons failed |

No spec goes live. No spec is wired into `quantanamo_paper_signals`.

## What the sample can and cannot say

Membership is point-in-time from the vendored pitindex files (`research/universe/`). Reconciliation rows that paste today's names back onto the seed date were dropped. Of 693 S&P 500 names that were members at some point in 2010–2018, Yahoo still returns a history for 476. The other 217 are delisted or renamed, so a rule that buys losers still misses many of the names that did not come back. The spec's 0.25 percentage-point haircut for R1 would take the +0.038% development mean negative. Sector comes from SEC SIC through the frozen map in `prereg/sic_to_sector.json`. Gross profit, assets, and diluted EPS are SEC frames with a 45-day lag after the period end, because a frame has no filing timestamp. Insider dates in the bulk files are `30-MAR-2010`; a filing with no acceptance clock is treated as after the close. Many officer rows have a blank title, so the $250k CEO or CFO arm only fires when the title is filled in.

The frozen hashes are in `20261216000000_quantanamo_prereg.sql`. Applying that migration records the specs. It does not record these results until `steward_record_edge_test` is called, and that function forces `membership_point_in_time` to `partial` so a logged test does not enter the sizing pool. The migration was not applied.
