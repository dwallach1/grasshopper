# Phase 6

The mandate changed before this run. The book is a short-horizon swing book. It does not buy or hold SPY, QQQ, or a sector ETF. The Phase 5 rule `spy-core-70-top-decile-satellites` is repealed and was not tested again. SPY appears below only as a reference line.

`prereg/V6.0.json` was committed before any of these numbers were computed. Five rules, no more. Development is the point-in-time S&P 500 from 2010 through 2018 and the S&P 400 from its 2011-11-20 seed through 2018. The confirm look is the S&P 400 from 2019-01-01 through 2025-06-30, scored once. S&P 500 over that same span had already been used for earnings rules and for Phase 5, so it is reported and is not the gate. July 2025 onward is spent.

A name has to be a member that day and in the top quintile of 20-session realized volatility. Each side costs 8 bp plus 10% of that day's ATR as a percent of price, capped at 50 bp. The book starts at $4,700, buys $450 at a time, and holds at most eight lots. The line is 7% under the entry and is checked on the daily close. A missing bar stays missing.

Yahoo had no bar for 229 of 693 S&P 500 names in the development window and 361 of 753 S&P 400 names. In the confirm window it missed 170 of 726 S&P 400 names. The current SEC ticker list also had no CIK for 386 of the 1,103 S&P 400 symbols, so those names can never show an 8-K. Names that were delisted and then dropped by Yahoo are the ones a loser-buying rule most needs. They are absent here, and the rules still lost.

## Development, 2010–2018

Mean excess is the trade after costs minus the equal-weight high-vol universe over the same days. t is clustered by entry week. The book columns use the $450 lot and the eight-lot cap.

| Rule | Trades | Mean | Median | Excess | t | Profit factor | CAGR | Max DD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V1 gap-and-go | 330 | −0.75% | −0.69% | −0.66% | −2.57 | 0.64 | −3.0% | −25% |
| V2 post-earnings | 821 | −0.36% | −0.33% | −0.78% | −3.79 | 0.85 | −3.7% | −30% |
| V3 oversold | 1,223 | −0.78% | −0.48% | −1.09% | −7.47 | 0.68 | −23.3% | −91% |
| V4 breakout | 801 | −0.78% | −0.68% | −0.96% | −5.15 | 0.68 | −9.7% | −62% |
| V5 two rules at once | 273 | −0.50% | −0.41% | −0.45% | −1.75 | 0.72 | −1.6% | −15% |
| Live bundle, as traded | 1,057 | +0.15% | −0.92% | −0.25% | −1.37 | 1.07 | +1.6% | −17% |

SPY's price CAGR over the same sessions was +9.2%. The book did not own it.

## Confirm, S&P 400, 2019 through June 2025

| Rule | Trades | Mean | Median | Excess | t | Profit factor | CAGR | Max DD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V1 | 198 | −1.10% | −1.00% | −1.37% | −2.89 | 0.64 | −3.5% | −21% |
| V2 | 450 | −0.93% | −1.54% | −1.11% | −2.59 | 0.75 | −7.6% | −47% |
| V3 | 832 | −1.14% | −0.92% | −1.40% | −6.19 | 0.64 | −30.4% | −91% |
| V4 | 353 | −0.59% | −0.70% | −1.01% | −2.25 | 0.82 | −3.6% | −25% |
| V5 | 145 | −0.90% | −0.66% | −1.18% | −2.43 | 0.68 | −2.0% | −13% |
| Live bundle | 538 | +0.63% | −0.95% | +0.01% | 0.03 | 1.23 | +4.5% | −14% |

SPY's price CAGR was +14.9%. Not held.

![Mean excess, development and confirm](phase6_excess.svg)

## Gate

A rule had to show positive excess against the high-vol universe in both windows, a development t of at least 2, a positive median or a profit factor of at least 1.3 in both, a still-positive excess after the best 2% of trades are removed, and a book drawdown of 35% or less. None did. Every rule's excess is negative in both windows, and every development t is negative. Dropping the best 2% makes them worse. The live ratchet, scored on daily closes only, does not turn any of them positive. There is no passer, so there is no entry, size, line, and exit to hand the scan routine.

## Windows that do not choose

S&P 500, 2019 through June 2025, was already searched. V1's own trades there were slightly positive after costs (mean +0.04%, median +0.22%, profit factor 1.02) and still lagged the high-vol universe by 0.41% a trade. The other four rules were negative. That window is not the gate.

From July 2025, descriptive only, V4's excess was +0.25% with a t of 0.21, and removing the best 2% left it negative. The other rules lost. A short spent window does not revive a rule that failed both earlier windows.
