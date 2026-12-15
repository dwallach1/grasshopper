-- Record the frozen C5.0 spec and the portfolio results.
-- No new grants. The existing prereg policies stay as they are.
-- security invoker on the functions already shipped. This file only inserts.
-- membership_point_in_time is partial and the thesis is paper_only, so sizing is unchanged.
-- Not applied by the research run.

insert into public.quantanamo_prereg_specs (spec_id, sha256, frozen_at, body)
values (
  'C5.0',
  'c7d9a8f80a9b67fdd26ef0e16467e29692312d5eefd1f5daef1998a64c2a05fa',
  timestamptz '2026-12-15 03:10:00+00',
  $c5${
  "spec_id": "C5.0",
  "frozen_at": "2026-12-15T03:10:00+00:00",
  "git_commit_of_code": "081870cc65034c6ea97dde1df3477736b1d9d550",
  "question": "Does a SPY core plus the live earnings bundle beat the bundle alone on a $4,700 cash account?",
  "excluded": ["PLTR"],
  "account": {
    "start_equity": 4700,
    "cash_yield": 0,
    "margin": false,
    "fractional_shares": true,
    "max_satellite_lots": 8,
    "max_new_satellites_per_week": 6,
    "max_deployed": 0.9,
    "cost_bp_per_side": 8
  },
  "bundle": "The phase-3 owner bundle already measured: 6-of-6 year-ago diluted EPS beats, skip a prior-session run-up of 5% or more, enter at the pre-news close, sell a red open when the year-ago change is positive and the reaction open is below that close, otherwise the 7% ratchet for 15 sessions. A missing input skips the name.",
  "score_for_D": "The live sheet has no continuous score among names that already pass 6-of-6. The pre-registered score is the year-ago diluted EPS change the bundle already uses, (eps - eps four quarters earlier) / abs(prior), known only after the 45-day frame lag. A setup is top decile when that change is at or above the 90th percentile of bundle candidates in the prior 252 sessions, and only once 30 earlier candidates exist. Today's name is not in its own percentile. A missing change is not top decile.",
  "variants": {
    "A": "Buy SPY with 100% of cash on the first session. Hold. No satellites.",
    "B": "Live bundle only. Cash earns nothing between trades. Each new lot targets 90% of equity divided by 8.",
    "C50": "Resting core is 50% of equity in SPY. Satellite room is 40% of equity, split across up to 8 lots. A satellite is funded from cash, and from SPY only down to the 50% floor.",
    "C70": "Same as C50 with a 70% SPY floor and 20% satellite room.",
    "D50": "C50, and a satellite is taken only when its score is top decile.",
    "D70": "C70, and a satellite is taken only when its score is top decile."
  },
  "rebalance": "On the first session of each month, and on the first session, set SPY to the core floor without spending more cash than is available and without selling SPY below the floor. Satellite exits return to cash and are not required to rebuild SPY until the next rebalance, except that the floor is refilled then.",
  "fills": "Stock entry and exit prices are the phase-4 bundle prices. SPY trades at that session's close. Each fill pays 8 bp.",
  "metrics": ["cagr", "max_drawdown", "sharpe_rf0_daily", "worst_month", "turnover", "short_term_gain_share"],
  "datasets": {
    "dev": "SP500 point-in-time 2010-01-01..2018-12-31, fresh $4,700",
    "second": "SP500 point-in-time 2019-01-01..2025-06-30, fresh $4,700. This window was already used to search earnings rules. It is a second check, not a clean confirmation.",
    "holdout_descriptive": "2025-07-01 onward, fresh $4,700. Spent. Reported, not used to choose."
  },
  "gate": "C50, C70, D50, or D70 replaces B only if its Sharpe and its CAGR both beat B on dev and both beat B on the second period. A is the benchmark, not a candidate to replace B. The spent holdout cannot promote a variant. If none beat B on both periods, the live book stays the live book.",
  "n_variants": 6
}
$c5$::jsonb
)
on conflict (spec_id) do nothing;

do $body$
declare
  v_thesis text := 'quantanamo-edge-phase5';
  v_row jsonb;
  v_cycle bigint;
  v_test bigint;
begin
  insert into public.theses (
    id, name, summary, status, confidence, time_horizon, stance, falsifier, paper_only, created_at, updated_at
  ) values (
    v_thesis,
    'Phase 5 core and satellite',
    'SPY core plus the live earnings bundle on a $4,700 cash account. Research record only.',
    'forming', 40, 'days_to_weeks', 'neutral',
    'A core mix replaces the bundle only if it beats the bundle on Sharpe and CAGR in both pre-registered windows.',
    true, pg_catalog.now(), pg_catalog.now()
  )
  on conflict (id) do nothing;

  for v_row in select value from jsonb_array_elements($rows$[{"key": "phase5:C5.0:dev:A", "variant": "A", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": 0.09187407432976102, "drawdown": -0.20178483869435326, "reason": "benchmark_not_a_candidate", "summary": {"variant": "A", "cagr": 0.09187407432976102, "sharpe": 0.6633899843845074, "max_drawdown": -0.20178483869435326, "worst_month": -0.09334299400420631, "turnover": 0.06789184910353813, "short_term_gain_share": null, "end": 10356.34893140664, "buys": 0, "window": "dev"}}, {"key": "phase5:C5.0:dev:B", "variant": "B", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": -0.004337006375390695, "drawdown": -0.20523502232768143, "reason": "bundle_trails_spy", "summary": {"variant": "B", "cagr": -0.004337006375390695, "sharpe": -0.012009167530471316, "max_drawdown": -0.20523502232768143, "worst_month": -0.06148286799985592, "turnover": 20.79944119667949, "short_term_gain_share": 1.0, "end": 4519.923808031495, "buys": 832, "window": "dev"}}, {"key": "phase5:C5.0:dev:C50", "variant": "C50", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": 0.04480340272236982, "drawdown": -0.15193172240547081, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "C50", "cagr": 0.04480340272236982, "sharpe": 0.506672202271092, "max_drawdown": -0.15193172240547081, "worst_month": -0.05487347458652492, "turnover": 9.680402934240151, "short_term_gain_share": 1.0, "end": 6969.274640659264, "buys": 832, "window": "dev"}}, {"key": "phase5:C5.0:dev:C70", "variant": "C70", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": 0.0641654159246019, "drawdown": -0.16324879363419498, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "C70", "cagr": 0.0641654159246019, "sharpe": 0.606745352254956, "max_drawdown": -0.16324879363419498, "worst_month": -0.06925186661701843, "turnover": 4.947716955148116, "short_term_gain_share": 1.0, "end": 8219.887055453462, "buys": 832, "window": "dev"}}, {"key": "phase5:C5.0:dev:D50", "variant": "D50", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": 0.051279563016812135, "drawdown": -0.10824955242042456, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "D50", "cagr": 0.051279563016812135, "sharpe": 0.6856457434868088, "max_drawdown": -0.10824955242042456, "worst_month": -0.04622226142034469, "turnover": 1.663002140678218, "short_term_gain_share": 1.0, "end": 7367.3133780715, "buys": 127, "window": "dev"}}, {"key": "phase5:C5.0:dev:D70", "variant": "D70", "window": "dev", "start": "2010-01-01", "end": "2018-12-31", "cagr": 0.06753384532308293, "drawdown": -0.1453948054450298, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "D70", "cagr": 0.06753384532308293, "sharpe": 0.6734879171912271, "max_drawdown": -0.1453948054450298, "worst_month": -0.06497623322837054, "turnover": 0.9097826221303827, "short_term_gain_share": 1.0, "end": 8456.730462857146, "buys": 127, "window": "dev"}}, {"key": "phase5:C5.0:second:A", "variant": "A", "window": "second", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.14929309952250058, "drawdown": -0.3410474689324394, "reason": "benchmark_not_a_candidate", "summary": {"variant": "A", "cagr": 0.14929309952250058, "sharpe": 0.7876274903369511, "max_drawdown": -0.3410474689324394, "worst_month": -0.12998720210699632, "turnover": 0.09267994435975502, "short_term_gain_share": null, "end": 11597.94432528062, "buys": 0, "window": "second"}}, {"key": "phase5:C5.0:second:B", "variant": "B", "window": "second", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.02341805227633853, "drawdown": -0.24360801081918682, "reason": "bundle_trails_spy", "summary": {"variant": "B", "cagr": 0.02341805227633853, "sharpe": 0.2893221215618349, "max_drawdown": -0.24360801081918682, "worst_month": -0.06222667558008732, "turnover": 22.03464834241868, "short_term_gain_share": 1.0, "end": 5462.064477873008, "buys": 635, "window": "second"}}, {"key": "phase5:C5.0:second:C50", "variant": "C50", "window": "second", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.08662438456996191, "drawdown": -0.21546288467803942, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "C50", "cagr": 0.08662438456996191, "sharpe": 0.7303404800748342, "max_drawdown": -0.21546288467803942, "worst_month": -0.0690370406190356, "turnover": 9.889393103561755, "short_term_gain_share": 1.0, "end": 8059.453117405046, "buys": 635, "window": "second"}}, {"key": "phase5:C5.0:second:C70", "variant": "C70", "window": "second", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.11122717936340387, "drawdown": -0.26220876730787923, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "C70", "cagr": 0.11122717936340387, "sharpe": 0.775062632669291, "max_drawdown": -0.26220876730787923, "worst_month": -0.09257920786220197, "turnover": 5.010370715305003, "short_term_gain_share": 1.0, "end": 9320.18509817443, "buys": 635, "window": "second"}}, {"key": "phase5:C5.0:second:D50", "variant": "D50", "window": "second", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.06473807800932474, "drawdown": -0.19007250647686813, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "D50", "cagr": 0.06473807800932474, "sharpe": 0.6643012304984017, "max_drawdown": -0.19007250647686813, "worst_month": -0.06379535306989259, "turnover": 1.7824520663241488, "short_term_gain_share": 1.0, "end": 7062.246679308053, "buys": 105, "window": "second"}}, {"key": "phase5:C5.0:second:D70", "variant": "D70", "window": "second", "start": "2019-01-01", "end": "2025-06-30", "cagr": 0.10016298755582054, "drawdown": -0.25033782063356735, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "D70", "cagr": 0.10016298755582054, "sharpe": 0.7464389145969244, "max_drawdown": -0.25033782063356735, "worst_month": -0.09001378351610556, "turnover": 0.974315471843989, "short_term_gain_share": 1.0, "end": 8734.013436530819, "buys": 105, "window": "second"}}, {"key": "phase5:C5.0:holdout:A", "variant": "A", "window": "holdout", "start": "2025-07-01", "end": "2026-12-31", "cagr": 0.08655314511844203, "drawdown": -0.11459526655375551, "reason": "benchmark_not_a_candidate", "summary": {"variant": "A", "cagr": 0.08655314511844203, "sharpe": 0.6615130827729747, "max_drawdown": -0.11459526655375551, "worst_month": -0.05196863494571724, "turnover": 0.603799655099302, "short_term_gain_share": null, "end": 5302.842379231361, "buys": 0, "window": "holdout"}}, {"key": "phase5:C5.0:holdout:B", "variant": "B", "window": "holdout", "start": "2025-07-01", "end": "2026-12-31", "cagr": -0.07197496880868948, "drawdown": -0.14801114122892955, "reason": "bundle_trails_spy", "summary": {"variant": "B", "cagr": -0.07197496880868948, "sharpe": -0.6047463251847242, "max_drawdown": -0.14801114122892955, "worst_month": -0.04398702073736582, "turnover": 26.173572896486824, "short_term_gain_share": 1.0, "end": 4216.345351981989, "buys": 170, "window": "holdout"}}, {"key": "phase5:C5.0:holdout:C50", "variant": "C50", "window": "holdout", "start": "2025-07-01", "end": "2026-12-31", "cagr": 0.009896142266414332, "drawdown": -0.09004515593040385, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "C50", "cagr": 0.009896142266414332, "sharpe": 0.15270296956209345, "max_drawdown": -0.09004515593040385, "worst_month": -0.045528392724690114, "turnover": 12.100228871476412, "short_term_gain_share": 1.0, "end": 4767.770458220894, "buys": 170, "window": "holdout"}}, {"key": "phase5:C5.0:holdout:C70", "variant": "C70", "window": "holdout", "start": "2025-07-01", "end": "2026-12-31", "cagr": 0.04383226764154324, "drawdown": -0.09157482868169553, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "C70", "cagr": 0.04383226764154324, "sharpe": 0.45331851080931945, "max_drawdown": -0.09157482868169553, "worst_month": -0.046148187833723875, "turnover": 6.3649257361053, "short_term_gain_share": 1.0, "end": 5002.454793966611, "buys": 170, "window": "holdout"}}, {"key": "phase5:C5.0:holdout:D50", "variant": "D50", "window": "holdout", "start": "2025-07-01", "end": "2026-12-31", "cagr": -0.0008372652189673202, "drawdown": -0.10405779095452217, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "D50", "cagr": -0.0008372652189673202, "sharpe": 0.03653131288080284, "max_drawdown": -0.10405779095452217, "worst_month": -0.03598358510295707, "turnover": 3.35067719919971, "short_term_gain_share": 1.0, "end": 4694.280175819771, "buys": 43, "window": "holdout"}}, {"key": "phase5:C5.0:holdout:D70", "variant": "D70", "window": "holdout", "start": "2025-07-01", "end": "2026-12-31", "cagr": 0.038333845981061376, "drawdown": -0.09957913332688373, "reason": "beats_B_trails_spy_not_installed", "summary": {"variant": "D70", "cagr": 0.038333845981061376, "sharpe": 0.41754470224100504, "max_drawdown": -0.09957913332688373, "worst_month": -0.03879660387855621, "turnover": 1.9823632158295936, "short_term_gain_share": 1.0, "end": 4964.192155494234, "buys": 43, "window": "holdout"}}]$rows$::jsonb)
  loop
    insert into public.research_cycles (
      external_key, thesis_id, hypothesis, preregistered_outcome, preregistered_at,
      stage, status, iteration, created_at, updated_at
    ) values (
      'phase5:C5.0',
      v_thesis,
      'A SPY core plus the live earnings bundle beats the bundle alone on a cash account.',
      'Replace the bundle only if Sharpe and CAGR both beat it in 2010-2018 and in 2019-2025-06.',
      timestamptz '2026-12-15 03:10:00+00',
      'research', 'open', 1, pg_catalog.now(), pg_catalog.now()
    )
    on conflict (external_key) do update set updated_at = pg_catalog.now()
    returning id into v_cycle;

    insert into public.strategy_tests (
      external_key, cycle_id, variant_label, status, total_return, max_drawdown,
      cost_multiplier, failure_reason, autopsy, tested_at, price_source,
      window_start, window_end, params_json
    ) values (
      v_row->>'key',
      v_cycle,
      v_row->>'variant',
      'killed',
      (v_row->>'cagr')::double precision,
      (v_row->>'drawdown')::double precision,
      1,
      v_row->>'reason',
      'Core mixes beat the bundle and trail a SPY hold. No single passer was installed.',
      pg_catalog.now(),
      'yahoo_chart_1d+sec_edgar',
      (v_row->>'start')::date,
      (v_row->>'end')::date,
      jsonb_build_object('membership_point_in_time', 'partial', 'summary', v_row->'summary')
    )
    on conflict (external_key) do update set
      total_return = excluded.total_return,
      max_drawdown = excluded.max_drawdown,
      failure_reason = excluded.failure_reason,
      params_json = excluded.params_json,
      tested_at = pg_catalog.now()
    returning id into v_test;

    insert into public.test_scenarios (
      test_id, scenario_key, market_regime, cost_multiplier, outcome, metric_value, tested_at
    ) values (
      v_test, 'book', v_row->>'window', 1, 'fail', (v_row->>'cagr')::double precision, pg_catalog.now()
    )
    on conflict (test_id, scenario_key) do update set
      metric_value = excluded.metric_value,
      tested_at = pg_catalog.now();

    insert into public.backtest_artifacts (
      test_id, thesis_id, artifact_kind, title, mime_type, payload_json, source
    ) values (
      v_test, v_thesis, 'summary_json',
      'C5.0 ' || (v_row->>'window') || ' ' || (v_row->>'variant'),
      'application/json', v_row->'summary', 'yahoo_chart_1d+sec_edgar'
    );
  end loop;
end
$body$;
