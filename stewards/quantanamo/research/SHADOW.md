# QUANTANAMO shadow rank and shadow ratchet

Written 2026-12-15, before the replay numbers below were computed. Research only.
The live sheet order and the live exit are unchanged.

## What is live

- The earnings sheet still sorts on `beat_history_6of6`, then a complete history, then `crash_dump_am`, then `quality_drawdown`.
- `line_watch.py` still exits the whole lot when a regular-session print touches the lot's own line. A low that closes back above the line still counts. A 5-minute bar counts the same way.
- A horizon mark is an official close: a non-filled daily bar, or a Robinhood quote whose `close.date` is the horizon session and whose `close.source` is `sip-list-exchange-close`. A last trade, a previous close, a live snapshot, and a 5-minute bar are not written. The pass is retried.
- Sizing stays `steward_sizing_guidance`. `size_mirror.py` is a test copy of the equity branch. It does not place an order. PLTR is refused there and on the sheet.

## What is shadow

`rank_score.py` (`shadow-rank-v1`) puts a second number on each sheet row. Points, when the input is present:

| Input | Points |
|---|---|
| Beat rate, at least 4 comparable quarters | `(beats/compared - 0.5) * 2` |
| Distance from the 52-week high | `+0.5` if at least 30% under the high, `-0.5` if within 5%, else 0 |
| Prior regular session | `-0.75` if it rose 8% or more (`run_up_skip`), else 0 |
| Median dollar volume, last 20 sessions | `-0.5` under $20 million, else 0. Fewer than 10 priced sessions stays missing |
| Median realized/implied on at least 2 prior prints | `-0.25` above 1.5, `+0.25` under 0.5, else 0 |
| Market proxy, 20-session return into the prior session | `-0.25` if `-8%` or worse, else 0 |

A missing input is listed on `shadow.missing` and is not treated as zero. The sheet order does not read the score.

`exit_ratchet.py` (`shadow-ratchet-v1`) replays, on later regular sessions only:

1. The line in force is the line from prior sessions.
2. An open through the line exits the remainder at the open.
3. A low at or below the line exits the remainder at the line.
4. A high at least `+8%` over entry raises the next session's line to cost. It never moves down.
5. A high at least `+12%` raises the next session's line to 93% of the running high.
6. A high at least `+20%`, if the line did not fire first, sells half at `entry * 1.20`.
7. The remainder sells at the close of session 15. A path that runs out of bars is incomplete and is left out of the mean.

The structural comparison uses a line 7% under the entry close, the midpoint of the 6-8% band. That fraction is a replay assumption. It is not a new live default. Both paths subtract 10 bps. That cost is an assumption, not a measured spread.

## Promotion bar for this file

This replay cannot promote either rule, whatever the numbers are. The names are nine mega-caps (AAPL, MSFT, AMZN, GOOGL, JPM, COST, HD, WMT, NFLX) plus SPY as the regime proxy, not the high-cap earnings calendar. Several events share one name and one tape. Implied-versus-realized history was not in the pull, so that component stays missing. A later promotion would need the high-cap calendar, at least 40 names, the shadow top half ahead of the live 6/6 split after the same cost, and the ratchet ahead of the structural line with the two largest winners removed still positive.

## Data

Robinhood `get_equity_historicals`, `interval=day`, `bounds=regular`, `adjustment_type=split`, 2025-01-01 through 2026-12-16, fetched 2026-12-15. A bar with `interpolated: true` is stored and then skipped. Earnings are Robinhood `get_earnings_results` for the same names, same day. Financial Datasets was not used: the prepaid balance was exhausted, and every data call there was refused. SPY is the regime proxy only. It is not a candidate.

## Replay

`python3 stewards/quantanamo/research/replay.py`

The numbers in the next section are that command's summary on 2026-12-15. They are not a P/L forecast and they are not a reason to change the live order or the live exit.

## Results (2026-12-15)

60 events had an entry close and a close five sessions later. Three were dropped for a missing close: HD 2025-05-20 and NFLX 2025-04-17 (the entry session is before the saved bars) and COST 2026-12-10 (five sessions had not closed). `implied_vs_realized` is missing on every event. No name had a prior session of +8% or more, so `run_up_skip` did not fire. Returns below are after the 10 bps assumption.

| Split | n | Mean 5-session return after 10 bps |
|---|---|---|---|
| Higher shadow score | 30 | -0.008423 |
| Lower shadow score | 30 | -0.000582 |
| Live `beat_history_6of6` | 4 | -0.008435 |
| Not 6/6 | 56 | -0.004222 |

The higher shadow scores lost more than the lower scores. On this sample the new score did not pick the winners. It stays off the live order.

53 events had a complete 15-session exit path. A low that closed back above the line is an exit on both paths.

| Path | n | Mean | Mean without the two largest winners |
|---|---|---|---|---|
| Structural line, 7% under entry | 53 | -0.011156 | -0.019145 |
| Shadow ratchet | 53 | -0.008819 | -0.016591 |

The ratchet lost less than the fixed line here, and it still lost money after removing the two largest winners. Both means are negative. That is not a promotion. The live exit stays the lot's own line, judged by `line_watch.py`.

`promote_shadow_rank` and `promote_ratchet` are both false.
