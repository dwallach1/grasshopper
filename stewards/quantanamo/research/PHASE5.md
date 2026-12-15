# Phase 5

The question was frozen in `prereg/C5.0.json` before the book was run. A $4,700 cash account, no margin, fractional shares, at most eight satellite lots, six new satellites a week, and 90% invested. Stock and SPY fills pay 8 bp a side. Cash earns nothing. The satellite is the live earnings bundle: 6-of-6 year-ago EPS beats, skip a 5% run-up, enter at the pre-news close, sell a red open, otherwise the 7% ratchet. PLTR is excluded.

The live sheet has no continuous score among names that already pass 6-of-6. Variant D uses the year-ago EPS change, ranked only against earlier bundle candidates over the prior 252 sessions, and only after 30 of them exist. A name is not in its own percentile.

The gate was: C50, C70, D50, or D70 replaces B only if Sharpe and CAGR both beat B in 2010–2018 and both beat B again in 2019–2025-06. Each window starts a fresh $4,700. A, the 100% SPY hold, is the benchmark and is not a candidate. The 2025-07+ window is spent and is not part of the gate. 2019–2025-06 was already used to search earnings rules, so it is a second check, not a clean sample. That limit is in the frozen spec.

Sharpe uses daily returns and a zero cash rate, annualized by sqrt(252). The tax-drag proxy is the share of positive realized dollars held 365 days or less. Every satellite gain in these runs was short-term, so that share is 1 wherever the bundle traded. SPY buy-and-hold realizes nothing inside the window, so its share is blank.

## 2010–2018

| Variant | CAGR | Sharpe | Max drawdown | Worst month | Turnover | End |
| --- | --- | --- | --- | --- | --- | --- |
| A SPY | 9.19% | 0.66 | −20.2% | −9.3% | 0.07 | $10,356 |
| B bundle only | −0.43% | −0.01 | −20.5% | −6.2% | 20.8 | $4,520 |
| C50 | 4.48% | 0.51 | −15.2% | −5.5% | 9.7 | $6,969 |
| C70 | 6.42% | 0.61 | −16.3% | −6.9% | 5.0 | $8,220 |
| D50 | 5.13% | 0.69 | −10.8% | −4.6% | 1.7 | $7,367 |
| D70 | 6.75% | 0.67 | −14.5% | −6.5% | 0.9 | $8,457 |

1,314 bundle events. B took 832. D took 127.

## 2019 through June 2025

| Variant | CAGR | Sharpe | Max drawdown | Worst month | Turnover | End |
| --- | --- | --- | --- | --- | --- | --- |
| A SPY | 14.93% | 0.79 | −34.1% | −13.0% | 0.09 | $11,598 |
| B bundle only | 2.34% | 0.29 | −24.4% | −6.2% | 22.0 | $5,462 |
| C50 | 8.66% | 0.73 | −21.6% | −6.9% | 9.9 | $8,059 |
| C70 | 11.12% | 0.78 | −26.2% | −9.3% | 5.0 | $9,320 |
| D50 | 6.47% | 0.66 | −19.0% | −6.4% | 1.8 | $7,062 |
| D70 | 10.02% | 0.75 | −25.0% | −9.0% | 1.0 | $8,734 |

1,035 events. B took 635. D took 105.

![CAGR, development and second period](phase5_cagr.svg)

## The gate

All four core variants beat B on Sharpe and on CAGR in both periods. The gate, read literally, says each of them replaces B.

None of them beat A on CAGR in either period. In the second period none beat A on Sharpe either. In 2010–2018, D50 and D70 have a higher Sharpe than A and a lower CAGR, because they hold less of the market and give back less in the worst drawdown. The spec does not choose among the four passers, and it does not say that beating B is the same as beating the SPY hold.

The live path is unchanged. Replacing B with a core that still trails the hold would be a choice among four passers the spec does not rank. The account that simply holds SPY remains ahead of every satellite mix on the measure that compounds.

## Spent window, descriptive only

Fresh $4,700 from 2025-07-01 through the last session in the file. Not used to choose.

| Variant | CAGR | Sharpe | Max drawdown | Buys |
| --- | --- | --- | --- | --- |
| A | 8.66% | 0.66 | −11.5% | 0 |
| B | −7.20% | −0.61 | −14.8% | 170 |
| C50 | 0.99% | 0.15 | −9.0% | 170 |
| C70 | 4.38% | 0.45 | −9.2% | 170 |
| D50 | −0.08% | 0.04 | −10.4% | 43 |
| D70 | 3.83% | 0.42 | −10.0% | 43 |

The same ordering shows up: more SPY, higher CAGR, and the bundle alone loses money. It is a short window and it was already spent.

## Ledger

`20261218200000_quantanamo_phase5_prereg.sql` inserts `C5.0` and its hash into `quantanamo_prereg_specs`, then records each variant through `steward_record_edge_test`. That function forces `membership_point_in_time` to `partial` and the thesis is `paper_only`, so the rows do not enter sizing. Every recorded test is `killed`: the gate against B passed for the core mixes, and they were not installed. The migration was not applied.
