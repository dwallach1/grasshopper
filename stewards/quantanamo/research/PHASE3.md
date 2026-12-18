# Phase 3

The 2025-07 holdout was already spent on the fourteen rules in `PREREG.md`. It is not used here to pick a new rule. Live defaults stay `live` rank and `structural` exit.

Two measurements are in this file. The first replays the book the owner named, on train and on that spent holdout. The second ranks eight pre-registered rules on the train window only. The top three are paper nominees. Sessions on and after 2026-12-16 are the new holdout, and `forward_track.py` records them without placing an order.

## The live selection, out of sample

This is not the study baseline (every S&P earnings event, a fixed 7% line). It is also not what the coded sheet does today. The sheet ranks analyst 6/6 beats and does not drop a run-up. The ratchet and the red-open exit are not the shipping default. The replay below is the owner's bundle, translated onto this file:

- 6-for-6 year-ago EPS beat history. These are not analyst estimates. The file has no analyst estimates.
- Skip when the prior session rose 5% or more, and skip when that run-up is missing.
- Line at 6%, 7%, and 8%. The 7% line is the midpoint. The other two are the band, not a search, and the best of the three is not a selection.
- Ratchet from there: line to cost at +8%, trail at 93% of the high from +12%, sell half at +20%.
- If the year-ago change is positive and the reaction open is below the entry, sell at that open.
- Same cash book as the earlier study: $5,000, lot $437.50, 8 open, 6 new a week, 10 bps round trip, cash only, regular session, no PLTR.

Returns are per round trip that the book could take. Sharpe is not annualized.

| Window | Line | Trades | Mean | Median | Hit rate | Sharpe | Mean ex top 2 | Max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Train | 6% | 324 | +3.23% | +1.88% | 54.9% | 0.40 | +3.09% | 3.5% |
| Train | 7% | 323 | +3.20% | +1.89% | 55.1% | 0.39 | +3.06% | 3.9% |
| Train | 8% | 318 | +3.24% | +1.98% | 55.7% | 0.39 | +3.10% | 3.6% |
| Holdout | 6% | 123 | +0.62% | −1.10% | 38.2% | 0.07 | +0.28% | 5.6% |
| Holdout | 7% | 119 | +0.42% | −1.10% | 37.0% | 0.05 | +0.07% | 5.3% |
| Holdout | 8% | 119 | +0.29% | −1.10% | 37.0% | 0.03 | −0.07% | 5.6% |

At the 7% midpoint the holdout mean is slightly positive (+0.42%). The typical trade lost (−1.10% median, 37% hit rate). Dropping the two best holdout trades leaves +0.07%, and at the 8% line that figure is negative. Train was about +3.2% with the median still positive, so the gap between the windows is the result. The live selection is not a proven edge. No default changes.

![Live selection, train against holdout](phase3_live.svg)

## Train search

`PHASE3_PREREG.md` was written before this search. N is 8. Window is 2019-01-01 through 2025-06-30, 9,943 events. `phase3.py search` reads `events_train.parquet` only. Deflated Sharpe uses the same haircut as `search.py`. The trials are correlated, so the haircut is too small.

A missing feature skips the name. The two drift rules enter at the reaction close and hold up to 10 sessions on a 7% line. The others enter at the pre-news close on the same line. Revenue and EPS residuals are the quarter versus the average of the prior four quarter-ends in the SEC frame, then a point-in-time percentile over the prior 252 days. The top fifth is the rule. The frame has no filing timestamp, so a later amendment can sit in a period that ended before the filing. 12-1 momentum is the close 21 sessions ago over the close 252 sessions ago. Sector strength is the 60-session return minus that day's median for the same GICS sector. The regime filter is SPY versus its 200-session average.

| Rank by deflated Sharpe | Rule | Trades | Mean | Median | Hit rate | Deflated Sharpe | Mean ex top 2 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `rev_trend_drift` | 362 | +1.04% | +0.30% | 52.8% | 0.049 | +0.85% |
| 2 | `eps_trend_drift` | 401 | +0.87% | +0.27% | 51.9% | 0.034 | +0.72% |
| 3 | `sector_rs_pos` | 731 | +0.71% | −0.23% | 48.7% | 0.010 | +0.47% |
|  | `reversal_21_neg` | 658 | +0.37% | −0.39% | 48.0% | −0.027 | +0.27% |
|  | `near_high_10` | 570 | +0.12% | −0.75% | 46.0% | −0.059 | −0.12% |
|  | `mom_12_1_pos` | 772 | −0.10% | −0.94% | 45.6% | −0.075 | −0.19% |
|  | `spy_below_200` | 219 | −0.26% | −1.64% | 45.2% | −0.144 | −0.57% |
|  | `spy_above_200` | 694 | −0.77% | −1.60% | 43.5% | −0.161 | −0.89% |

![Train means. Dark bars are the three paper nominees.](phase3_train.svg)

The top three are locked in `phase3_nominees.json`. They are paper only. `sector_rs_pos` has a negative median, so its small positive mean is not a typical trade. None of the eight was scored on the 2025-07 holdout, and none is a live default.

The same limits as the earlier study still apply. The universe is current S&P 500 members, so names that left the index are missing. Surprise is year-ago EPS or a revenue residual, not an analyst surprise. A 30-minute post-open rule was not tested.

## Forward paper

`forward_track.py` is the daily entrypoint. It refuses a session before 2026-12-16, refuses PLTR, and refuses a bar dated after the record day, so a sell cannot use a later print. A day with no name writes a flat row. A buy or sell whose close is missing is stored with a null price. A stop that the bar's low traded through is stored as the line level and labeled `rule_line`. A gap through the line uses that bar's open.

```
python3 stewards/quantanamo/forward_track.py record --day 2026-12-16 --events day.json
python3 stewards/quantanamo/forward_track.py report
```

`build_forward_events.py` builds `day.json` for a record day from SEC EDGAR 8-K item 2.02 events, the SEC XBRL frames, and real daily bars (saved Robinhood `get_equity_historicals`, either the `bars` or the older `historicals` shape, else Yahoo daily chart bars, the study's price source). It writes the events that enter that day and the events behind open paper buys, never a bar after the record day, and never PLTR.

```
python3 stewards/quantanamo/forward_track.py build --day 2026-12-16 --out day.json
python3 stewards/quantanamo/forward_track.py daily --day 2026-12-16 --out day.json --execute
python3 stewards/quantanamo/forward_track.py sync-ledger --since 2026-12-16 --execute
```

`daily` builds the events file and records the day. With `--execute`, `record` and `daily` send every row decided for that day to the ledger, including rows a run without `--execute` had already journaled. `sync-ledger` sends journal rows that are not in `public.quantanamo_paper_signals` yet and never rewrites the journal. Both read the ledger first and skip rows already there, and the RPC itself ignores a duplicate `(session_date, rule_id, symbol, action)`. A flat row for a day and rule that also has a buy or sell that day came from a run with no events file. It stays in the journal and is not sent to the ledger.


`--execute` calls `steward_record_paper_signal`. Without it, the command prints the SQL and appends `forward_journal.jsonl`, which is gitignored. A second write of the same day, rule, symbol, and action changes nothing.

The ledger table is `public.quantanamo_paper_signals` (`20261215140000_quantanamo_paper_signals.sql`, mirrored as `supabase/schemas/122_quantanamo_paper_signals.sql`). It is not applied in this change. Grants are `quantanamo_worker` and `service_role` only. `desk_public_reader`, `oddsborne_worker`, and `bandit_worker` are revoked. The worker does not bypass row level security, and both functions are security invoker, so the table has `quantanamo_worker_select` (`using (true)`) and `quantanamo_worker_insert` (`with check (true)`). There is no update or delete policy, and no policy for any other role. The identity sequence is granted to the same two roles so an insert can allocate an id. The steward RPC allowlist adds the two function names on `quantanamo_worker` only.

Those forward rows are the untouched holdout for the three nominees.
