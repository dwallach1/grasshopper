# Phase 3 pre-registration

Written before the phase 3 train search was run. The 2025-07 holdout is not an input to this search. It was already used for the fourteen rules in `PREREG.md`.

## Live book, measured, not searched

The coded sheet ranks analyst 6/6 beats and does not drop a run-up. The ratchet and the red-open exit are not the live default. The bundle below is the book the owner named, translated onto this file. Beats are year-ago EPS, not analyst estimates. A missing input skips the trade.

- Enter only a 6-for-6 year-ago beat history.
- Skip when the prior session rose 5% or more.
- Line starts 7% under the entry, the midpoint of the 6-8% band. The same book is also reported at 6% and at 8%. Those two are the band, not candidates, and they are not used to pick a rule.
- From there the ratchet applies: line to cost at +8%, trail at 93% of the high from +12%, sell half at +20%.
- If the year-ago change is positive and the reaction open is below the entry, sell at that open.
- Otherwise the time stop is the close of the 15th later session.
- Same cash book as the earlier study: $5,000, lot $437.50, 8 open, 6 new a week, 10 bps, no margin, regular session, no PLTR.

This bundle is reported on the train window and on the spent holdout. The holdout number is the answer to whether that book was positive out of sample. It does not choose among the rules below.

## Train search, N = 8

Window: 2019-01-01 through 2025-06-30. Same book and the same 7% line or 10-session stop, except the two drift rules, which enter at the reaction close. A missing feature skips the name.

1. `eps_trend_drift` — reaction close when this quarter's EPS minus the average of the prior four quarters, divided by the absolute average, is in the top fifth of such residuals over the prior 252 days.
2. `rev_trend_drift` — the same with SEC revenue. No revenue, no trade.
3. `near_high_10` — pre-news entry only when the close is within 10% of the 252-session high.
4. `mom_12_1_pos` — pre-news entry only when the return from 252 sessions ago to 21 sessions ago is positive.
5. `reversal_21_neg` — pre-news entry only when the prior 21-session return is negative.
6. `sector_rs_pos` — pre-news entry only when the 60-session return beats that day's median for the same GICS sector.
7. `spy_above_200` — pre-news entry only when SPY's close is above its 200-session average.
8. `spy_below_200` — pre-news entry only when SPY's close is below that average.

Deflated Sharpe uses this N of 8 and the same haircut as `search.py`. Ranking for the paper tracker is by deflated Sharpe among rules with at least 40 round trips. The top three are locked. They are not promoted. If fewer than three reach 40 trades, the tracker follows only those that do.

## Forward paper

Signals on or after 2026-12-16 are the new holdout. The tracker does not record an earlier day. It does not place an order. A missing close is stored as null.
