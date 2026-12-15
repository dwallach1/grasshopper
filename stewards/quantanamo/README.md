# QUANTANAMO box scripts

Versioned copies of the bookmark sweep QUANTANAMO runs at the end of every scan. `sync_box.sh` restores them to `/workspace/bookmark-ingest/`. Those two scripts are standard library only; outputs (`sql/`, `out/`, `pages/`) stay on the box.

## Line watch

`line_watch.py` is the regular-hours check of each open equity lot against its own exit line. On each poll the price is the regular-session low since the last poll: minute bars in that window, or the day's low since the previous check when that low's time is known (or the previous check was at or before the session open). A print at or below the line is a line exit. The printed run notes name the bar and its timestamp (`trigger_bar`, `trigger_at`). A premarket or after-hours print is not an exit; the lot is `review_at_open` and the gap is judged on the next regular-session trade. With no regular-session bar, the check compares the last trade and says so. The script does not place an order.

```bash
python3 stewards/quantanamo/line_watch.py judge payload.json
```

`payload.json` carries `lots` (`id`, `symbol`, `invalidation_price`, `opened_at`), `last_poll_at`, `now`, and `bars` / `last_trades` / `session_lows` keyed by symbol. Prices are strings. `judge` prints the run notes and exits 0.

`exit_ratchet.py` replays a different path (line to cost at +8%, trail at 93% of the high from +12%, sell half at +20%). It is shadow. It does not change a lot's line and it does not place an order. `research/EVENT_STUDY.md` is the S&P 500 study. The holdout from 2025-07 did not promote the ratchet, so `QUANTANAMO_EXIT_RULE` and `QUANTANAMO_RANK_RULE` stay at the live defaults.

## Equity pass marks

`pass_marks.py` prices logged equity skips once the 5th regular NYSE session has closed. `portfolio_exposure` and `broker_fills` only carry tickers QUANTANAMO owns or traded, so without this writer the resolver leaves those rows at `resolve_status = no_mark_yet`.

There is no QUANTANAMO scheduled Python entry in this repo. The bookmark scripts do not call it, and the Cloudflare research cron does not import it. Run it on the box after the Agentic heartbeat / end of scan (the same moment a taken bet would be marked), or call `pass_marks.sweep_quietly()` from that path. `QUANTANAMO_PASS_MARKS=0` skips the sweep.

```bash
bash /workspace/grasshopper/stewards/sync_box.sh
/workspace/quantanamo/.venv/bin/python /workspace/quantanamo/pass_marks.py --dry-run
/workspace/quantanamo/.venv/bin/python /workspace/quantanamo/pass_marks.py
```

`sync_box.sh` creates `/workspace/quantanamo` and a venv from `requirements.txt`. Ledger calls go through `steward_rpc.py`, the same file BANDIT and ODDSBORNE use (`steward_pending_decision_marks` / `steward_record_decision_mark` as `quantanamo_worker`).

Prices come from Financial Datasets (`https://api.financialdatasets.ai`, the provider the knowledge worker already uses). The key is `FINANCIAL_DATASETS_API_KEY` in the environment or the steward secrets file. The mark is the close of the first non-filled daily bar whose NYSE session close is at or after `horizon_at` (`GET /prices`, `interval=day`). `observed_at` is that session close (16:00 America/New_York, 13:00 on an early close), not the bar's date stamp. A 5-minute bar is not that close. A Robinhood quote counts only when `close.date` is the horizon session and `close.source` is `sip-list-exchange-close` (`pass_marks.py --select payload.json` reads a saved quote and bars and does not write). A last trade, a previous close, and a live snapshot are not written: the pass is retried. A snapshot is still read after 18 hours so a ticker the provider does not list can be flagged with `no_price_reason`. A snapshot that has a price is withheld. Network errors are retried.

## Earnings implied move on open lots

`earnings_implied.py` stores, per open equity lot, the next earnings report and the ATM straddle used for open risk (`public.equity_implied_moves` via `steward_record_equity_implied_move`). Until that report is out, the lot's open risk is the max of the line distance and `(straddle / underlying) × position market value`. After the report, the line only. A missing chain or quote is stored as `implied_move_missing` and the line is used. The expiry written is the nearest listed expiration on or after the report date, including a monthly expiry weeks later.

There is no Robinhood client in this process. Each pass:

```bash
bash /workspace/grasshopper/stewards/sync_box.sh
python3 /workspace/quantanamo/earnings_implied.py plan
# Call the printed Robinhood tools, save the raw responses, then:
python3 /workspace/quantanamo/earnings_implied.py write payload.json --execute
```

`plan` prints the open lots with no current implied-move row and the calls: `get_earnings_results` (`symbol`; one held name, so the upcoming quarter is included past the 31-day market calendar), `get_option_chains` (`underlying_symbol`), `get_equity_quotes` (`symbols`), then `get_option_instruments` (`chain_symbol`, `state`, and `expiration_dates` once the nearest listed expiry on or after the report is known) and `get_option_quotes` (`instrument_ids` of the ATM call and put). `write` reads that file and prints `select public.steward_record_equity_implied_move(...)`. `--execute` runs it. `--dry-run` prints the SQL only. A missing quote is stored as `implied_move_missing`. No price is invented. From the repo the same commands are `python3 stewards/quantanamo/earnings_implied.py plan` and `write`. `QUANTANAMO_EARNINGS_IMPLIED=0` skips `sweep_quietly`.

`v_ledger_watchdog.equity_implied_move_gaps` counts those lots (no row, or a report still ahead with no straddle and no missing flag), so a missed write is a number on the watchdog.

When a new equity lot will be held through that print, pass the same fraction into sizing before the buy: `p_expected_move = implied_move_fraction(straddle, underlying)` on `steward_sizing_guidance` (7th argument; `0.094` is a 9.4% move). Leave it null when the lot will not be held through a print. `risk_distance` comes back `expected_move` when that fraction is wider than the exit line, and the returned notional is the line-sized starter scaled by line/move. `size_note` says it in plain words. Under $1 the call returns `below_minimum` and a zero size.

After the report's release clock (09:30 America/New_York for a before-the-open print, 20:00 for an after-close print), `score` writes the realized move on that same row. An AM print uses the prior session's close as the reference and that session's open and close after the print. A PM print uses the report day's close and the next session's open and close. Bars come from Financial Datasets, or from Robinhood `get_equity_historicals` when `write` was given them. A missing bar is `score_missing_reason`. No bar is invented. `reported` flips when the score is stored. A close more than 1.5× the priced move, or an open through the exit, writes one `research_lessons` row and one `belief_updates` row (`kind` `earnings_print`, `new_confidence` null). Fewer than 5 scored closes stay a thin sample: the lesson says so, and `v_equity_earnings_scorecard.verdict` stays null. An expiry more than 7 days after the report is `expiry_loose` (the nearest listed expiry was already that far). That flag does not change the open-risk max.

`--price` is that post-session close when it is already in hand (a Robinhood regular-session close, or a Financial Datasets read from somewhere else). The command then skips the Financial Datasets fetch, so `FINANCIAL_DATASETS_API_KEY` is not required. `--price-source` is required with `--price` and must be `robinhood_historicals_rth_close` or `financialdatasets_mcp`. That name is stored on the score statement and on `equity_implied_moves.meta`. Any other name is rejected, and a close with no open is rejected when the source is missing. The reference close is the one already stored on the lot, otherwise the underlying the straddle was marked on. A stored post open is kept; a missing open does not invent one. `--lot` scores one due lot. With `--price`, `--lot` is required when more than one lot is due. A non-positive `--price` is rejected. Without `--price`, scoring still reads Financial Datasets.

```bash
python3 /workspace/quantanamo/earnings_implied.py score --price 105.25 --price-source robinhood_historicals_rth_close
python3 /workspace/quantanamo/earnings_implied.py score --price 105.25 --price-source financialdatasets_mcp --lot <lot_id> --execute
```

Score NFLX (after the close on 2026-10-20) and EFX (before the open on 2026-10-20) on the morning of 2026-10-21, after migration `20261019220000_equity_earnings_score.sql` is applied:

```bash
bash /workspace/grasshopper/stewards/sync_box.sh
python3 /workspace/quantanamo/earnings_implied.py score --execute
```

EFX can be fully scored that morning (the 10/20 session has closed). NFLX has its reference close and, after 09:30 ET, the 10/21 open; the 10/21 close is not usable until 16:00 ET, so the morning row is `no_post_close`. The same scoring runs at the end of `write <payload.json> --execute`.

## Earnings sheet from the full calendar

`earnings_sheet.py` builds the nightly earnings sheet from the Robinhood high-cap calendar, including names that are not in `public.symbols` yet. Lessons 190, 230, and 245 are that miss: a day-0 winner (AAON on 11/10) never reached the sheet because the autopsy only ranked names already on the list. The script ranks every calendar name. It does not size a trade and it does not place an order. PLTR is never a candidate.

After the close:

```bash
bash /workspace/grasshopper/stewards/sync_box.sh
python3 /workspace/quantanamo/earnings_sheet.py plan --sessions 2
# Call the printed Robinhood tools, save the raw responses, then:
python3 /workspace/quantanamo/earnings_sheet.py rank payload.json
python3 /workspace/quantanamo/earnings_sheet.py rank payload.json --execute
```

From the repo the same commands are `python3 stewards/quantanamo/earnings_sheet.py plan --sessions 2` and `rank`. `--sessions` is that many NYSE entry sessions. A session that has already closed is not one of them. The calendar also covers the next session, so its AM printers are ranked as entries of the last session. A Friday sheet includes Monday AM. The session before a holiday includes the next trading day's AM printers. A Friday-to-Monday window includes the weekend days the calendar tool needs.

`plan` prints `get_earnings_calendar` (`start_date`, `days`, `filter` `high_market_cap`), then `get_earnings_results` once per calendar symbol except PLTR, then `get_equity_historicals` (`interval` `day`, `bounds` `regular`, `adjustment_type` `split`, at most 10 symbols a call) starting 420 days earlier. `get_earnings` (Financial Datasets) is optional, and only for a symbol whose Robinhood history cannot be read.

`rank` reads `payload.json`:

```json
{
  "sessions": ["2026-11-12", "2026-11-13"],
  "in_symbols": ["ENS"],
  "get_earnings_calendar": {},
  "get_earnings_results": {"AAON": {}},
  "get_equity_historicals": {"AAON": {}}
}
```

`sessions` is the entry-session list `plan` printed. An AM print is included when the prior RTH session is on that list. A PM print is included when its own session is. Leave `sessions` off to rank every name in the saved calendar. `in_symbols` is the tickers from `public.symbols`. Leave it off and the sheet says the outside count was not counted. `--execute` ignores that list and reads `public.steward_symbols_present` first.

A beat is a reported EPS greater than that quarter's estimate. `beat_history_6of6` means the last 6 quarters before the report that have both numbers were all beats. Fewer than 6 is `no_history`. A tie is not a beat. The report being ranked is not part of the history. `quality_drawdown` is the 2026-09-25 screen: at least 30% below the high of the regular sessions in the 365 days before the prior session. From 2026-01-01 on, every one of those sessions has to have a bar. `crash_dump_am` is lesson 230: an AM print, at least 25% below that high, and a prior regular session close-to-close of -8% or worse. A missing EPS, estimate, or bar stays missing.

Each row also carries `shadow` (`rank_score.py`, rule `shadow-rank-v1`). The points are beat rate, distance from the high, a prior-session run-up of +8% or more, median dollar volume, implied-versus-realized history, and a 20-session market return. The sheet order does not read that score. A missing input stays missing and is listed on `shadow.missing`. Pass `market_bars` (SPY daily bars) and `implied_history` (prior `{implied, realized}` fractions per symbol) when they are in hand. The replay in `research/replay.py` measures the score and does not promote it.

`rank` prints the `research_queue` row (priority 1, source `earnings_sheet`) and `select public.steward_write_earnings_sheet(...)`. `--execute` writes it, marks the previous open `earnings_sheet` row done, and inserts any ranked symbol that is not in `public.symbols` (`status` `candidate`, mention counts left at 0). The topic line carries the 6/6 count and how many ranked names were outside `public.symbols`.

`select * from public.v_earnings_sheet_coverage` is that latest row's counts. `outside_symbols` is null when the coverage line has no number. The view is empty when this script has not written a sheet. It does not change `/api/health`.

## Evening autopsy: owed clip feedback

The same evening pass that writes the sheet also owes a lesson or a disposition for each closed equity clip. `steward_write_earnings_sheet`, `steward_open_equity_lots`, and `steward_entry_guidance` each return `owed_feedback`: `episode_id`, `symbol`, `closed_at`, `due_at`, and `overdue`. The list is the clips in `v_closed_equity_clips` with no `research_lessons.episode_id`, no non-rescore `belief_updates.episode_id`, and no `closed_clip_dispositions` row. An owed clip does not block the sheet, a lot write, or an entry.

`rank --execute` copies that list onto the printed result. Read it before the pass ends. For each row, do one of these. Do not invent a lesson for a name that is only overdue.

1. Write the close lesson. `steward_close_lesson` takes `position_id` (the episode id). It does not set `episode_id` on the insert. The belief it writes carries `lot_table` `position_episodes` and `lot_id`, and `research_lesson_id` when this call writes or names a lesson. The stamp trigger copies that onto `belief_updates.episode_id` and, when the lesson's `episode_id` is still null, onto `research_lessons.episode_id`. Pass `lesson_summary` (and `lesson_type`, `cycle_id`, and `lineage_role` when the summary cites an older lesson) so the lesson is the one that binds. `steward_record_earnings_lesson` binds the same way from `lot_id` when the print was an outlier. `dry_run: true` writes nothing.

```sql
select public.steward_close_lesson(jsonb_build_object(
  'steward', 'quantanamo',
  'position_id', '<owed_feedback.episode_id>',
  'confidence_delta', -3,
  'rationale', '<what this close taught, >= 20 chars>',
  'lesson_summary', '<what the close taught, >= 20 chars>',
  'lesson_type', 'exit',
  'cycle_id', 1
));
```

Over HTTPS: `{"fn": "steward_close_lesson", "args": {...}}`.

2. Or record that there is no new lesson. `steward_dispose_closed_clip` is idempotent per episode for the same reason, lesson, and note. `reason` is one of `already_covered` (requires `lesson_id` of a lesson that exists, on this lot's thesis; it does not copy that lesson's `episode_id`), `no_new_information` (requires `note`, 8 to 200 characters), or `scratch`. `dry_run: true` writes nothing. A second, different disposition for that episode is refused.

```sql
select public.steward_dispose_closed_clip(jsonb_build_object(
  'steward', 'quantanamo',
  'episode_id', '<owed_feedback.episode_id>',
  'reason', 'no_new_information',
  'note', '<why this close taught nothing new>'
));
```

Over HTTPS: `{"fn": "steward_dispose_closed_clip", "args": {...}}` as `quantanamo_worker`. `desk_public_reader` cannot call it. Apply migration `20261210183000_steward_dispose_closed_clip.sql` before the first call. CI does not apply it.

## Sector rows for the ontology proposer

`symbol_sectors.py` writes `public.symbol_sectors` from Financial Datasets `GET /company/facts` (header `X-API-KEY`, key `FINANCIAL_DATASETS_API_KEY`). Apply migration `20261123190000_ontology_sector_membership.sql` first, then `20261124190000_symbol_sector_robinhood_fundamentals.sql`, then `20261203190000_symbol_sector_fill.sql`. A company.facts row already in `financial_records` is upserted before another request is bought. A 200 with no sector, or a 404, stores `skip_reason = no_sector`. A missing key or HTTP 401/429/5xx stores nothing for that ticker. HTTP 402 or a credit/balance exhaustion response logs `financialdatasets_credit_exhausted` and exits 0. The operator fallback is `upsert_symbol_sector` with source `robinhood_fundamentals`. A symbol that already has a non-null sector keeps that source.

The same rules run without an operator. `earnings_sheet.py rank --execute` calls this fill after the sheet row is written, and a miss there does not fail the sheet. A missing `FINANCIAL_DATASETS_API_KEY` is a degraded fill: the sheet stays written, names already in the vault are kept, the rest are left as gaps, and the report says the key is not set. No sector is guessed. pg_cron job `symbol_sector_fill` (`5 */6 * * *`, ten minutes before `propose_ontology_candidates`) calls edge function `symbol-sector-fill`. The cron stays quiet until Vault has `project_url` and `secret_key` (the project default secret key). The function needs `FINANCIAL_DATASETS_API_KEY` in its environment. A name with an owned sector is not fetched again. `/api/health` `ontology_freshness.sector_gaps.line` says when the oldest gap is more than 24 hours old.

```bash
bash /workspace/grasshopper/stewards/sync_box.sh
/workspace/quantanamo/.venv/bin/python /workspace/quantanamo/symbol_sectors.py --dry-run
/workspace/quantanamo/.venv/bin/python /workspace/quantanamo/symbol_sectors.py
```

Then `select public.propose_ontology_candidates();`. Names with a sector become `<sector theme>:<SYMBOL>` candidates. Names without one show up as `no_sector` on that run.
