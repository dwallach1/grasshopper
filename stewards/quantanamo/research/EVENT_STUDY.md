# Earnings event study, 2026-12-15

The rules below were fixed in `PREREG.md` before this file was written. The holdout was opened once. Nothing here is a reason to change the live sheet order or the live exit.

## What the free sources could and could not do

Yahoo's daily chart API and the SEC's public filings are the prices and the dates. Yahoo's earnings-summary endpoint returned 401. Nasdaq's surprise API timed out. Stooq's CSV is behind a browser check. There is no analyst estimate in this table. Surprise is the change versus the year-ago quarter from the SEC XBRL frame `EarningsPerShareDiluted`. The frame does not carry a filing time, so a later amendment can be in the number. That is labeled, not hidden.

The universe is the current S&P 500 list (497 names after PLTR and names the SEC ticker file did not match). It is not a point-in-time index, and it is not the S&P 400. A clean mid-cap constituent file was not in the free sources used here. Survivorship bias remains.

Prices are Yahoo daily bars from 2018-01-01 through 2026-12-16, split-adjusted when Yahoo sent an adjusted close. A null print was dropped. Nothing was interpolated. Announcements are 8-K item 2.02 acceptance times.

Events with a pre-news close and a reaction bar: 9,943 from 2019-01-01 through 2025-06-30, and 2,153 from 2025-07-01 onward. 483 names in the train window. The 30-minute gap test was not run. The only free intraday window sits inside the holdout.

## Book

$5,000 cash, lot $437.50, at most 8 open and 6 new names a week, 10 bps round trip, regular session. A missing bar drops the trade.

## Train leaderboard

Mean trade return after the cost. Deflated Sharpe uses N = 14. The nominee is the eligible variant with the highest deflated Sharpe. Eligible means n ≥ 40, mean above the baseline, mean without the two largest winners above 0, and deflated Sharpe above 0.

| Rule | n | Mean | Median | Hit | Sharpe | Deflated | Mean ex top 2 | Max DD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | 890 | -0.00168 | -0.00987 | 0.462 | -0.018 | -0.076 | -0.00371 | 0.340 |
| skip_runup | 873 | -0.00301 | -0.01195 | 0.457 | -0.032 | -0.091 | -0.00508 | 0.336 |
| skip_near_high | 855 | -0.00049 | -0.00697 | 0.473 | -0.006 | -0.065 | -0.00193 | 0.256 |
| drawdown_only | 518 | 0.00824 | 0.00133 | 0.504 | 0.086 | 0.009 | 0.00680 | 0.185 |
| drift_10 | 295 | 0.00898 | 0.00298 | 0.515 | 0.134 | 0.033 | 0.00715 | 0.096 |
| drift_20 | 197 | 0.00887 | -0.01838 | 0.457 | 0.092 | -0.032 | 0.00481 | 0.132 |
| gap_hold | 394 | 0.00474 | 0.00153 | 0.510 | 0.085 | -0.003 | 0.00322 | 0.084 |
| gap_chase_open | 77 | -0.13552 | -0.13044 | 0.039 | -1.723 | -1.922 | -0.14035 | 0.602 |
| small_adv_bad_print | 101 | 0.01284 | 0.00687 | 0.594 | 0.247 | 0.074 | 0.01017 | 0.024 |
| line_6 | 918 | -0.00154 | -0.01556 | 0.446 | -0.017 | -0.074 | -0.00351 | 0.348 |
| line_8 | 869 | -0.00135 | -0.00646 | 0.478 | -0.014 | -0.073 | -0.00343 | 0.331 |
| ratchet | 882 | 0.02998 | 0.01769 | 0.543 | 0.285 | 0.226 | 0.02917 | 0.100 |
| red_open | 957 | -0.00047 | -0.01085 | 0.429 | -0.005 | -0.061 | -0.00236 | 0.335 |
| risk_off | 857 | -0.00435 | -0.01280 | 0.449 | -0.047 | -0.107 | -0.00646 | 0.400 |
| beat6_only | 327 | 0.01267 | 0.00776 | 0.535 | 0.136 | 0.039 | 0.00865 | 0.059 |

`ratchet` was the only nominee. `drawdown_only`, `drift_10`, `small_adv_bad_print`, and `beat6_only` also cleared the bar and lost the tie on deflated Sharpe. `gap_chase_open`, the daily version of the day-0 open chase, lost about 14% a trade. The 30-minute version was not tested.

Year slices, baseline vs ratchet, mean (mean ex top 2):

| Slice | Baseline | Ratchet |
|---|---|---|
| 2022 | -0.01512 (-0.01845) | 0.03570 (0.03275) |
| 2023 | -0.00368 (-0.00776) | 0.00451 (0.00107) |
| 2024 | 0.01106 (-0.00173) | 0.00710 (0.00174) |
| 2025 H1 | -0.02144 (-0.02714) | -0.01012 (-0.01695) |

In 2024 the fixed 7% line had the higher mean. The ratchet's train win is not in every year.

## Holdout, once

From 2025-07-01. Baseline n = 244, mean -0.00557, mean ex top 2 -0.00815. Ratchet n = 225, mean -0.00241, mean ex top 2 -0.00494.

The ratchet lost less than the baseline and still lost. The promotion rule needs the mean without the two largest winners to be above zero. It is not. `promote` is false.

## What stays live

The sheet order stays the live sort. The exit stays the lot's own line in `line_watch.py`. `QUANTANAMO_RANK_RULE=shadow` would sort by the shadow score. `QUANTANAMO_EXIT_RULE` defaults to `structural`. Neither default moved.

Capacity at this book is not the constraint. A $437 lot is a rounding error against the median dollar volume of these names. Turnover is the count of names in each row of the table.

Charts: `train_leaderboard.svg`, `holdout_once.svg`.
