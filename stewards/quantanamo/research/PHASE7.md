# Phase 7

Price-pattern rules lost after costs. This round is information from SEC filings. The spec in `prereg/E7.0.json` was committed before any of these numbers were computed. The book never buys an index fund or an ETF. PLTR is excluded. A filing with no acceptance timestamp is skipped, so a price from before the filing was public is never used.

Development is the point-in-time S&P 500 and S&P 400, 2010 through 2018. A different insider rule was already scored on the S&P 500 in that window, in Phase 4, and it failed. That look is not the confirm. The confirm set is the S&P 600 from the free point-in-time seed on 2021-03-31 through 2025-06-30. There is no free S&P 600 membership before that seed, so 2019 through March 2021 is not invented. S&P 400 from 2019 through June 2025 was spent by Phase 6 and was not used. July 2025 onward was not scored.

The gate is the Phase 6 bar, on the unfiltered book. Excess is the trade after costs minus the equal-weight point-in-time index over the same days. Costs are 8 bp per side plus 10% of ATR, capped at 50 bp. The account is $4,700, $450 starters, eight lots, and a 7% line on the daily close. The primary hold is 15 sessions.

E4 was not scored. Share counts exist on the SEC shares-outstanding frame, so market cap can be measured. The 8-K document text that would show an authorization and a dollar amount was not retrieved, and without that text the 5% test cannot be applied. Missing text is not a result.

## Development, 2010–2018

| Rule | Trades | Mean | Median | Excess | t | Profit factor | CAGR | Max DD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E1 cluster buys | 523 | −0.03% | −0.46% | −0.64% | −1.87 | 0.99 | −3.1% | −41% |
| E2 CEO or CFO | 299 | −0.04% | +0.05% | −0.75% | −2.26 | 0.98 | −1.7% | −23% |
| E3 initial 13D | 382 | −0.01% | −0.07% | −0.50% | −1.74 | 0.99 | −3.6% | −35% |
| E5 cluster after earnings | 269 | +0.39% | +0.21% | −0.56% | −0.97 | 1.14 | +0.2% | −26% |

Yahoo had no bar for 229 of 693 S&P 500 names and 361 of 753 S&P 400 names. The current SEC ticker list had no CIK for 495 development symbols, so those names have no acceptance time and no 13D.

## Confirm, S&P 600, April 2021 through June 2025

| Rule | Trades | Mean | Median | Excess | t | Profit factor | CAGR | Max DD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E1 | 291 | −0.35% | −0.85% | −0.46% | −1.01 | 0.91 | −9.8% | −43% |
| E2 | 220 | +0.57% | −0.57% | +0.40% | 0.70 | 1.17 | +0.7% | −13% |
| E3 | 84 | −1.18% | −4.33% | −1.00% | −1.02 | 0.76 | −2.3% | −11% |
| E5 | 182 | −0.53% | −1.02% | −0.63% | −1.00 | 0.86 | −6.8% | −29% |

Yahoo had no bar for 244 of 930 S&P 600 names. 242 symbols had no CIK on the current SEC list.

![Mean excess, development and confirm](phase7_excess.svg)

## Gate

Nothing passes. E1, E3, and E5 are negative against the universe in both windows. E2's confirm excess is positive, and that is the only positive excess in either window. It fails the rest of the confirm bar: the median is negative, the profit factor is 1.17, the t is 0.70, and removing the best 2% of trades leaves the excess negative. It also failed development, where the excess was −0.75%. A long-only result is flattered by the missing Yahoo names, because the names that later disappeared are the ones most likely to have been losses. E2 does not survive that caveat, and it does not clear the gate anyway.

There is no entry, size, line, and exit to hand the scan routine.
