-- Frozen V6.0 spec and the high-vol results. No new grants.
-- The prereg table already has quantanamo_worker select and insert policies.
-- Tests are killed. membership_point_in_time is partial and the thesis is paper_only.
-- Not applied by the research run.

insert into public.quantanamo_prereg_specs (spec_id, sha256, frozen_at, body)
values (
  'V6.0',
  '33586134d9cc37ed46f6cf657ef0cb1a0eeead53f9583375f3a7db36200c9850',
  timestamptz '2026-12-15 03:20:00+00',
  $v6${
  "spec_id": "V6.0",
  "frozen_at": "2026-12-15T03:20:00+00:00",
  "git_commit_of_code": "2897a6999c162ca0a34282f6bbe129c56591d3af",
  "mandate": "Short-horizon single stocks only. The book never buys or holds SPY, QQQ, a sector ETF, or any broad index fund. The Phase 5 SPY-core rule spy-core-70-top-decile-satellites is repealed and is not a variant here. SPY is a reference line in the report only.",
  "excluded": ["PLTR", "SPY", "QQQ", "XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY"],
  "account": {
    "start_equity": 4700,
    "starter_dollars": 450,
    "max_lots": 8,
    "cash_only": true,
    "margin": false,
    "fractional_shares": true,
    "line_below_entry": 0.07,
    "line_band": [0.06, 0.08]
  },
  "costs": "Per side: 8 bp plus a slippage haircut of 0.10 times ATR(14) / close, capped at 50 bp. ATR is the 14-session mean true range ending on the signal session, from raw high, low, and prior close. A missing ATR skips the name. The exit side uses the exit price over the entry price, same as earlier rounds.",
  "universe": "Point-in-time S&P 500 and S&P 400 from the vendored pitindex files, reconciliation rows dropped. On the signal session the name must be a member and in the top quintile of 20-session realized volatility (sample standard deviation of adjusted-close returns) among members with a finite value that day. A day with fewer than 50 finite vols is skipped. ATR is for the cost haircut, not a second membership test.",
  "missing": "A PIT member with no Yahoo bar in the window is counted as missing. No bar is filled in. A trade whose high-vol baseline has fewer than 20 names with both an entry close and an exit close has a missing excess and is left out of the excess mean.",
  "rules": {
    "V1": "Earnings reaction session from an 8-K item 2.02. Gap = open / prior close - 1 >= 4%. Volume >= 3 times the prior 20-session average. Close is in the top quarter of the day's range, (close - low) / (high - low) >= 0.75. Enter at that close. Exit at the 7% line on a later close, or at the close of the 5th session after entry.",
    "V2": "Day 0 is the earnings reaction session. The 3-session abnormal return is the stock's close on day 2 over the close before day 0, minus the same SPY move. Top decile means at or above the 90th percentile of earlier earnings events in the prior 252 sessions, and only after 30 earlier events. The name is not in its own percentile. Enter at the day-2 close if the name is top-vol that day. Exit at the 7% line or the close of the 10th session after entry.",
    "V3": "Adjusted close above its 200-session average, and either RSI(2) < 5 or the last three adjusted daily returns are each negative and sum to -8% or worse. Enter at that close. Exit at the first later close above the 5-session close average, or the 7% line, or the close of the 5th session, whichever is first.",
    "V4": "Close at or above the highest raw high of the prior 252 sessions, and volume at least twice the prior 20-session average. Enter at that close. Trail is 7% under the highest close since entry, checked on the daily close, or the close of the 10th session.",
    "V5": "Two or more of V1-V4 signal the same symbol on the same session. One entry, at that close. Exit at the 7% line or the close of the 5th session."
  },
  "book_order": "When more signals than free lots or cash, take the stronger signal first: V1 by gap, V2 by abnormal return, V3 by the more negative three-day return, V4 by volume ratio, V5 by how many rules fired and then by gap. Ties break by symbol. One open lot per symbol. A starter is $450. Cash that cannot fund $450 skips the name.",
  "excess": "Net trade return minus the equal-weight gross return of that day's top-vol members from the entry close to the exit close. That baseline is the beta control. It is not a position the book holds.",
  "gate": "A rule goes live only if, on the development window and on the S&P 400 confirm window, mean excess after costs is positive; the development t, clustered by entry week, is at least 2; the median net trade is positive or the profit factor is at least 1.3 in both windows; mean excess stays positive after the best 2% of trades are removed, in both windows; and the book max drawdown is 35% or less in both windows. The live ratchet is reported beside each rule and cannot promote a rule whose stated exit failed. If several pass, each passer is specified. None is retuned after the confirm look.",
  "ratchet_report": "The paired exit starts the line 7% under entry, moves it to the entry price after a +8% high, trails at 93% of the high after +12%, and sells half at +20%. Fills use the daily close only, so a line cross exits at that close rather than at an unseen intraday price. This column is not a sixth rule.",
  "datasets": {
    "dev": "S&P 500 PIT 2010-01-01..2018-12-31 and S&P 400 PIT from its 2011-11-20 seed through 2018-12-31. Fresh $4,700.",
    "confirm": "S&P 400 PIT 2019-01-01..2025-06-30. This membership window has not been used to score a strategy. One look, after dev, for the five frozen rules. Fresh $4,700.",
    "contaminated": "S&P 500 PIT 2019-01-01..2025-06-30 was used to search earnings rules and the Phase 5 book. Reported, not the gate.",
    "spent": "2025-07-01 onward, both indexes. Descriptive only."
  },
  "n_rules": 5
}
$v6$::jsonb
)
on conflict (spec_id) do nothing;

do $body$
declare
  v_thesis text := 'quantanamo-edge-phase6';
  v_row jsonb;
  v_cycle bigint;
  v_test bigint;
begin
  insert into public.theses (
    id, name, summary, status, confidence, time_horizon, stance, falsifier, paper_only, created_at, updated_at
  ) values (
    v_thesis,
    'Phase 6 volatility swings',
    'High-vol single-stock rules. No index fund. Research record only.',
    'forming', 40, 'days_to_weeks', 'neutral',
    'A rule goes live only if excess, the t, the median or profit factor, the trimmed mean, and the book drawdown all clear.',
    true, pg_catalog.now(), pg_catalog.now()
  )
  on conflict (id) do nothing;

  for v_row in select value from jsonb_array_elements($rows$[{"key": "phase6:V6.0:dev:V1", "variant": "V1", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": -0.02958523143040448, "drawdown": -0.24529690424355532, "summary": {"n": 330, "n_excess": 330, "mean_net": -0.007487449851269036, "median_net": -0.006932714871863583, "mean_excess": -0.0065673412093374605, "mean_excess_drop_top2pct": -0.00954832656556477, "t": -2.574657978895079, "profit_factor": 0.6367802422658347, "cagr": -0.02958523143040448, "max_drawdown": -0.24529690424355532, "window": "dev"}}, {"key": "phase6:V6.0:dev:V2", "variant": "V2", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": -0.036799985437211746, "drawdown": -0.30213315145555464, "summary": {"n": 821, "n_excess": 821, "mean_net": -0.003608206715826597, "median_net": -0.003300671494777383, "mean_excess": -0.007806278242732297, "mean_excess_drop_top2pct": -0.011638107052312578, "t": -3.791419048354145, "profit_factor": 0.8457717296286186, "cagr": -0.036799985437211746, "max_drawdown": -0.30213315145555464, "window": "dev"}}, {"key": "phase6:V6.0:dev:V3", "variant": "V3", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": -0.23274151620304662, "drawdown": -0.9103798460231504, "summary": {"n": 1223, "n_excess": 1223, "mean_net": -0.007750663862104913, "median_net": -0.004780905612338822, "mean_excess": -0.010902158591019466, "mean_excess_drop_top2pct": -0.014404378067371335, "t": -7.466720447464543, "profit_factor": 0.676389704226436, "cagr": -0.23274151620304662, "max_drawdown": -0.9103798460231504, "window": "dev"}}, {"key": "phase6:V6.0:dev:V4", "variant": "V4", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": -0.09690211566283069, "drawdown": -0.6190737312066681, "summary": {"n": 801, "n_excess": 801, "mean_net": -0.00782273121500917, "median_net": -0.0067733008670863345, "mean_excess": -0.009621412057849289, "mean_excess_drop_top2pct": -0.013001742057635244, "t": -5.154107219819754, "profit_factor": 0.6795344298889404, "cagr": -0.09690211566283069, "max_drawdown": -0.6190737312066681, "window": "dev"}}, {"key": "phase6:V6.0:dev:V5", "variant": "V5", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": -0.015458332717285583, "drawdown": -0.15072061682041016, "summary": {"n": 273, "n_excess": 273, "mean_net": -0.004999103749757212, "median_net": -0.00406579554466432, "mean_excess": -0.0045356157773792346, "mean_excess_drop_top2pct": -0.007674897459428651, "t": -1.7482654829482873, "profit_factor": 0.7234615699324674, "cagr": -0.015458332717285583, "max_drawdown": -0.15072061682041016, "window": "dev"}}, {"key": "phase6:V6.0:dev:live_bundle", "variant": "live_bundle", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": 0.015569438362872612, "drawdown": -0.17370797650334968, "summary": {"n": 1057, "n_excess": 1057, "mean_net": 0.001472000615862669, "median_net": -0.009215362751485778, "mean_excess": -0.0024625780376933385, "mean_excess_drop_top2pct": -0.006059709991141901, "t": -1.3684417060494218, "profit_factor": 1.065995266837691, "cagr": 0.015569438362872612, "max_drawdown": -0.17370797650334968, "window": "dev"}}, {"key": "phase6:V6.0:confirm:V1", "variant": "V1", "window": "confirm", "start": "2019-01-01", "end": "2025-06-30", "cagr": -0.03534578269483157, "drawdown": -0.21009030571064358, "summary": {"n": 198, "n_excess": 198, "mean_net": -0.010988833424185171, "median_net": -0.010036984420686257, "mean_excess": -0.013685497154161211, "mean_excess_drop_top2pct": -0.0167378753564151, "t": -2.8879507151775154, "profit_factor": 0.6387372252153638, "cagr": -0.03534578269483157, "max_drawdown": -0.21009030571064358, "window": "confirm"}}, {"key": "phase6:V6.0:confirm:V2", "variant": "V2", "window": "confirm", "start": "2019-01-01", "end": "2025-06-30", "cagr": -0.07600158524595235, "drawdown": -0.46537092012481773, "summary": {"n": 450, "n_excess": 450, "mean_net": -0.009315805672503653, "median_net": -0.015428575289377982, "mean_excess": -0.011106835831907982, "mean_excess_drop_top2pct": -0.017903817729699158, "t": -2.5904210551842164, "profit_factor": 0.7491623326604553, "cagr": -0.07600158524595235, "max_drawdown": -0.46537092012481773, "window": "confirm"}}, {"key": "phase6:V6.0:confirm:V3", "variant": "V3", "window": "confirm", "start": "2019-01-01", "end": "2025-06-30", "cagr": -0.3037456886617761, "drawdown": -0.9075537014963392, "summary": {"n": 832, "n_excess": 832, "mean_net": -0.011356406553234126, "median_net": -0.009236686743999887, "mean_excess": -0.013982406594798678, "mean_excess_drop_top2pct": -0.017718811498596523, "t": -6.186716258167058, "profit_factor": 0.6443073719540399, "cagr": -0.3037456886617761, "max_drawdown": -0.9075537014963392, "window": "confirm"}}, {"key": "phase6:V6.0:confirm:V4", "variant": "V4", "window": "confirm", "start": "2019-01-01", "end": "2025-06-30", "cagr": -0.03546672328343492, "drawdown": -0.24999331813357106, "summary": {"n": 353, "n_excess": 353, "mean_net": -0.005851788807698505, "median_net": -0.007032449816477559, "mean_excess": -0.010119963570156801, "mean_excess_drop_top2pct": -0.015560731938637308, "t": -2.2489815569293974, "profit_factor": 0.8177941351567736, "cagr": -0.03546672328343492, "max_drawdown": -0.24999331813357106, "window": "confirm"}}, {"key": "phase6:V6.0:confirm:V5", "variant": "V5", "window": "confirm", "start": "2019-01-01", "end": "2025-06-30", "cagr": -0.02024467586968659, "drawdown": -0.12811078069873771, "summary": {"n": 145, "n_excess": 145, "mean_net": -0.008955551492961704, "median_net": -0.006567244359973965, "mean_excess": -0.011774854469368722, "mean_excess_drop_top2pct": -0.014039649217478644, "t": -2.434804235150798, "profit_factor": 0.6791807635651442, "cagr": -0.02024467586968659, "max_drawdown": -0.12811078069873771, "window": "confirm"}}, {"key": "phase6:V6.0:confirm:live_bundle", "variant": "live_bundle", "window": "confirm", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.04452870667340414, "drawdown": -0.13665644616905992, "summary": {"n": 538, "n_excess": 538, "mean_net": 0.006345217864299702, "median_net": -0.009535678602877207, "mean_excess": 9.98983863690155e-05, "mean_excess_drop_top2pct": -0.00490587983284823, "t": 0.026726357731745132, "profit_factor": 1.2343673649039324, "cagr": 0.04452870667340414, "max_drawdown": -0.13665644616905992, "window": "confirm"}}]$rows$::jsonb)
  loop
    insert into public.research_cycles (
      external_key, thesis_id, hypothesis, preregistered_outcome, preregistered_at,
      stage, status, iteration, created_at, updated_at
    ) values (
      'phase6:V6.0', v_thesis,
      'A high-vol single-stock rule beats the equal-weight high-vol universe after costs.',
      'Positive excess in dev and in the S&P 400 confirm window, with the frozen risk checks.',
      timestamptz '2026-12-15 03:20:00+00',
      'research', 'open', 1, pg_catalog.now(), pg_catalog.now()
    )
    on conflict (external_key) do update set updated_at = pg_catalog.now()
    returning id into v_cycle;

    insert into public.strategy_tests (
      external_key, cycle_id, variant_label, status, total_return, max_drawdown,
      cost_multiplier, failure_reason, autopsy, tested_at, price_source,
      window_start, window_end, params_json
    ) values (
      v_row->>'key', v_cycle, v_row->>'variant', 'killed',
      nullif(v_row->>'cagr', '')::double precision,
      nullif(v_row->>'drawdown', '')::double precision,
      1, 'negative_excess',
      'No high-vol rule beat the high-vol universe. None was installed.',
      pg_catalog.now(), 'yahoo_chart_1d+sec_edgar',
      (v_row->>'start')::date, (v_row->>'end')::date,
      jsonb_build_object('membership_point_in_time', 'partial', 'summary', v_row->'summary')
    )
    on conflict (external_key) do update set
      total_return = excluded.total_return,
      max_drawdown = excluded.max_drawdown,
      params_json = excluded.params_json,
      tested_at = pg_catalog.now()
    returning id into v_test;

    insert into public.test_scenarios (
      test_id, scenario_key, market_regime, cost_multiplier, outcome, metric_value, tested_at
    ) values (
      v_test, 'book', v_row->>'window', 1, 'fail',
      nullif(v_row->>'cagr', '')::double precision, pg_catalog.now()
    )
    on conflict (test_id, scenario_key) do update set
      metric_value = excluded.metric_value, tested_at = pg_catalog.now();

    insert into public.backtest_artifacts (
      test_id, thesis_id, artifact_kind, title, mime_type, payload_json, source
    ) values (
      v_test, v_thesis, 'summary_json',
      'V6.0 ' || (v_row->>'window') || ' ' || (v_row->>'variant'),
      'application/json', v_row->'summary', 'yahoo_chart_1d+sec_edgar'
    );
  end loop;
end
$body$;
