# Pre-registration: earnings event study

Written before any train or holdout result was computed. The holdout file is not an input to selection.

## Data the free sources actually provide

- Universe: current S&P 500 constituents (GitHub `datasets/s-and-p-500-companies`), plus S&P 400 and S&P 600 when the Wikipedia tables parse. Today's members, not point-in-time. Survivorship bias is real and is a reason not to treat a win as a trading rule by itself. PLTR is dropped.
- Prices: Yahoo `v8/finance/chart` daily bars, split-adjusted close when Yahoo sends one. A null print is dropped. Nothing is interpolated.
- Announcement time: SEC submissions, 8-K items containing `2.02`, `acceptanceDateTime`.
- EPS: SEC XBRL frame `us-gaap/EarningsPerShareDiluted` `USD-per-shares` `CY{year}Q{quarter}`. This is the filed quarterly figure, not an analyst estimate. Yahoo quoteSummary returned 401, Nasdaq's surprise API timed out, and Stooq's CSV is behind a browser check, so there is no analyst surprise in this study. Year-ago EPS change is the surprise. A quarter without a year-ago figure stays missing.
- The frame endpoint does not carry a filing timestamp. Using that EPS at the 8-K is the standard SEC compromise and can include a later amendment. It is not I/B/E/S.
- Sector for the sheet fill is the SEC SIC description, not Financial Datasets.

## Holdout

Events whose pre-news session is on or after 2025-07-01 are holdout. `search.py` refuses a row on or after that date. The holdout is scored once, after the rule below picks at most one variant.

## Book (every variant, including the baseline)

- Start cash $5,000. No margin. A buy that needs more cash than is on hand is skipped.
- At most 8 open lots. At most 6 new entries per ISO week.
- Lot size $437.50, which is 70% of $5,000 divided by 8.
- One open lot per symbol. Regular session only.
- Cost is 5 bps of the entry notional plus 5 bps of the exit notional (10 bps round trip when the two prices match).
- A path with a missing bar before the exit is dropped, not filled in.
- Baseline entry is the close of the last session before the news. The line is judged on later regular sessions. A gap through the line exits at that open. A low at or below the line exits at the line, including a low that closes back above it. If the line is not hit, the exit is the close of the 10th later session.

## Baseline (not a trial)

`baseline`: among that week's names, prefer a 6-for-6 year-ago beat history, then a higher beat count. Exit is the 7% line or the 10-session close.

## Trials (N = 14)

Same book. One change from the baseline, except where the entry itself moves to after the news.

1. `skip_runup` — drop a name whose prior session rose 8% or more. A missing prior session stays out.
2. `skip_near_high` — drop a name within 5% of its 252-session high.
3. `drawdown_only` — enter only when the close is at least 30% under that high.
4. `drift_10` — no pre-news entry. Enter the reaction close when the year-ago surprise is in the top decile of surprises in the prior 252 days (past events only). Exit is the 7% line or 10 sessions.
5. `drift_20` — the same entry, 20-session time stop.
6. `gap_hold` — reaction gap at least +3% and the close at or above the open. Enter the reaction close. 7% line or 5 sessions.
7. `gap_chase_open` — before-the-open news only, top-decile surprise, gap at least +3%. Buy the open, sell the close. This is the daily version of test 82. The 30-minute version is not run: the only free intraday history sits inside the holdout, and using it would leak.
8. `small_adv_bad_print` — bottom quartile of 20-day dollar volume inside that week's names, negative year-ago surprise, reaction close above the open. Enter the reaction close. 7% line or 5 sessions. This is not a Russell 2000 test.
9. `line_6` — baseline entries, 6% line.
10. `line_8` — baseline entries, 8% line.
11. `ratchet` — baseline entries, shadow ratchet (cost at +8%, 93% trail from +12%, half off at +20%), 15-session time stop.
12. `red_open` — baseline entries. When the year-ago surprise is positive and the reaction open is below the entry, exit at that open.
13. `risk_off` — baseline entries, skipped when SPY's 20-session return into the entry is -8% or worse. A missing SPY return skips the entry.
14. `beat6_only` — baseline rank, and the entry must be 6 for 6.

## Selection, before the holdout is opened

On events from 2019-01-01 through 2025-06-30, a variant is eligible only when all of these hold:

- at least 40 round trips
- mean return after the 10 bps cost is above the baseline mean
- mean return with the two largest winners removed is above 0
- deflated Sharpe above 0, with N = 14

Deflated Sharpe uses the Bailey and Lopez de Prado expected maximum of N independent trials:

`z = (1 - 0.5772156649) * norms.ppf(1 - 1/N) + 0.5772156649 * norms.ppf(1 - 1/(N*e))`

`threshold = z / sqrt(n - 1)`

`deflated = sharpe - threshold`

Sharpe is the mean trade return divided by the sample standard deviation. It is not annualized. Trials are not independent (they share names and dates). The haircut is therefore too small, not too large. A variant that fails this bar fails.

If several variants are eligible, the one with the highest deflated Sharpe is the nominee. If none are eligible, nothing is nominated and the holdout is still reported for the baseline only.

## Holdout promotion

The nominee is promoted only when the holdout, scored once, has at least 20 round trips, a mean above the holdout baseline, and a mean above 0 after removing the two largest winners. Otherwise the live sheet order and the live exit stay as they are. The flag default does not move.
