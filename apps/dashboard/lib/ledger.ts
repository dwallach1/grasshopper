import { mapBacktestArtifacts } from './backtest-artifacts';
import { mapClipDispositions, mapOwedClosedClips } from './closed-clip-feedback';
import { z } from 'zod';

import {
  mapAgentRuns,
  mapAutomations,
  mapCandidates,
  mapCatalysts,
  mapCloudRuns,
  mapCloudTasks,
  mapCount,
  mapCycles,
  mapEvidence,
  mapFills,
  mapInsights,
  mapIntents,
  mapLessons,
  mapOntologyActions,
  mapOntologySymbols,
  mapPostmortems,
  mapPredictions,
  mapProposals,
  mapQueue,
  mapRelations,
  mapRiskControls,
  mapRuns,
  mapScores,
  mapScenarios,
  mapTests,
  mapThemes,
  type JsonObjectRow,
} from './ledger-map';
import { assembleTeam, emptyTeam } from './desk-team';
import type { DeskPayload, DeskTeamPayload } from './ledger-types';
import {
  emptyMemeCoins,
  mapMemeCoins,
  type MemeCoinsPayload,
} from './meme-book';
import { publicPublishableKey, publicSupabaseUrl } from './auth-env';
import {
  hasDatabaseUrl,
  isPostgresPermissionDenied,
  isPostgresUndefinedRelation,
  openSql,
  type Sql,
} from './postgres';
import { AGENTIC_LAST4 } from './book-performance';
import {
  emptyPredictionMarkets,
  mapPredictionMarkets,
  type PredictionMarketsPayload,
} from './prediction-book';
import { mapBeliefs } from './beliefs';
import {
  assembleDesk,
  bookFields,
  decorateDesk,
  loadDeskFromRest,
} from './ledger-live';
import { attachPnlStart, PNL_TAIL_LIMIT } from './pnl-inception';

const JsonArraySchema = z.array(z.object({}).passthrough());

async function optionalRows(label: string, query: Promise<JsonObjectRow[]>): Promise<JsonObjectRow[]> {
  try {
    return JsonArraySchema.parse(await query);
  } catch (error) {
    if (error instanceof Error && isPostgresPermissionDenied(error.message)) {
      console.error(JSON.stringify({ event: 'ledger_query_denied', table: label, error: error.message }));
      return [];
    }
    throw error;
  }
}

export async function loadDesk(accessToken: string): Promise<DeskPayload> {
  if (hasDatabaseUrl()) return loadDeskFromPostgres();
  return loadDeskFromRest({
    supabaseUrl: publicSupabaseUrl(),
    apiKey: publicPublishableKey(),
    accessToken,
  });
}

export { loadDeskFromRest, REST_FETCH_MS } from './ledger-live';
import { mapLessonWaits } from './lesson-waits';
import { mapShadowCandidates } from './shadow-tally';
import { orreryBundle } from '@quantanamo/contracts/orrery';
import { mapBenchmarkCloses } from './desk-curve';
import { mapPaperSignals, withScorecard } from './ledger-live';
import { mapStewardScorecard, type StewardScorecardPayload } from './steward-scorecard';
import { mapLedgerWatchdog, WATCHDOG_LIST_LIMIT, type LedgerWatchdog } from './ledger-watchdog';

export async function loadDeskFromPostgres(): Promise<DeskPayload> {
  const sql = openSql();
  try {
    const [
      theses,
      symbols,
      beliefs,
      evidence,
      scores,
      relations,
      runs,
      cloudRuns,
      cloudTasks,
      automations,
      catalysts,
      queue,
      lessons,
      postmortems,
      cycles,
      tests,
      artifacts,
      scenarios,
      agentRuns,
      accountLatest,
      accountFirst,
      positions,
      exposures,
      intents,
      proposals,
      fills,
      insights,
      predictions,
      riskControls,
      themes,
      ontologySymbols,
      candidates,
      actions,
      sourceCount,
      symbolCount,
      openResearch,
      testsKilled,
      testsSurvived,
      testsRetired,
      scenarioCells,
      openPositions,
      queuedTasks,
    ] = await Promise.all([
      sql`
        select id, name, summary, status, confidence, stated_confidence, results_confidence, time_horizon, stance,
               variant_perception, falsifier, created_at, updated_at
        from public.theses
        order by confidence desc, name
      `,
      sql`
        select thesis_id, symbol, role
        from public.thesis_symbols
        order by weight_hint desc, symbol
      `,
      optionalRows(
        'belief_updates',
        sql`
        select id, thesis_id, domain_id, agent_id, prior_confidence, new_confidence,
               rationale, observed_at,
               jsonb_strip_nulls(jsonb_build_object(
                 'kind', 'playbook_rule',
                 'rules', coalesce(rules, '[]'::jsonb),
                 'steward', steward,
                 'research_lesson_id', research_lesson_id
               )) as meta
        from public.active_playbook_rules
        union all
        (
          select id, thesis_id, domain_id, agent_id, prior_confidence, new_confidence,
                 rationale, observed_at, meta
          from public.belief_updates
          where coalesce(meta->>'kind', '') is distinct from 'playbook_rule'
          order by observed_at desc, id desc
          limit 80
        )
        order by observed_at desc, id desc
      `,
      ),
      sql`
        select id, thesis_id, evidence_type, direction, summary, source_url, confidence, created_at
        from public.thesis_evidence
        order by created_at desc, id desc
        limit 200
      `,
      sql`
        select id, thesis_id, scored_at, confidence, momentum, evidence_quality,
               catalyst_strength, portfolio_fit, risk, notes
        from public.thesis_scores
        order by scored_at desc, id desc
        limit 400
      `,
      sql`
        select src_thesis_id, dst_thesis_id, relation_type, strength, rationale
        from public.thesis_relations
      `,
      sql`
        select id, run_type, started_at, completed_at, notes
        from public.runs
        order by started_at desc, id desc
        limit 80
      `,
      optionalRows(
        'cloud_runs',
        sql`
        select id, trigger_key, trigger_source, market_slot, mode, status,
               scheduled_for, started_at, completed_at, error_text, summary::text as summary
        from public.cloud_runs
        order by coalesce(started_at, scheduled_for, created_at) desc
        limit 40
      `,
      ),
      optionalRows(
        'cloud_tasks',
        sql`
        select id, run_id, task_type, entity_type, entity_key, status, attempt_count,
               error_text, queued_at, started_at, completed_at
        from public.cloud_tasks
        order by
          case status when 'queued' then 0 when 'running' then 1 else 2 end,
          queued_at desc
        limit 60
      `,
      ),
      sql`
        select id, name, status, rrule, model, next_run_at, last_run_at
        from public.codex_automations
        order by status, next_run_at nulls last, name
      `,
      sql`
        select id, thesis_id, symbol, catalyst_type, event_date::text as event_date,
               summary, source, status, created_at
        from public.catalysts
        order by event_date nulls last, created_at desc
      `,
      sql`
        select id, priority, status, topic, reason, source, created_at, updated_at
        from public.research_queue
        order by status, priority desc, created_at desc
      `,
      sql`
        select id, cycle_id, test_id, thesis_id, lesson_type, summary, market_regime,
               incorporated, episode_id, created_at
        from public.research_lessons
        order by created_at desc, id desc
      `,
      sql`
        select id, trade_proposal_id, thesis_id, created_at, outcome, lesson
        from public.postmortems
        order by created_at desc, id desc
        limit 40
      `,
      sql`
        select id, external_key, thesis_id, hypothesis, preregistered_outcome,
               preregistered_at, stage, status, iteration, market_regime
        from public.research_cycles
        order by updated_at desc, id desc
      `,
      sql`
        select id, external_key, cycle_id, variant_label, status, total_return, max_drawdown,
               deflated_sharpe, cost_multiplier, stress_regime, failure_reason, autopsy, tested_at,
               price_source, window_start::text as window_start, window_end::text as window_end,
               symbols, params_json
        from public.strategy_tests
        order by tested_at desc, id desc
      `,
      optionalRows(
        'backtest_artifacts',
        sql`
        select id, test_id, thesis_id, artifact_kind, title, mime_type, payload_json,
               storage_bucket, storage_path, source, created_at
        from public.backtest_artifacts
        order by created_at desc, id desc
      `,
      ),
      sql`
        select id, test_id, scenario_key, market_regime, cost_multiplier, outcome,
               metric_value, breach_type
        from public.test_scenarios
        order by tested_at desc, id desc
      `,
      sql`
        select id, cycle_id, agent_role, independence_group, price_blinded, status, summary, created_at
        from public.agent_runs
        order by created_at desc, id desc
      `,
      sql`
        select observed_at, account_label, total_value, equity_value, cash, buying_power, source
        from public.account_snapshots
        where account_label ilike '%agentic%'
        order by observed_at desc, id desc
        limit 200
      `,
      sql`
        select observed_at, account_label, total_value, equity_value, cash, buying_power, source
        from public.account_snapshots
        where account_label ilike '%agentic%'
        order by observed_at asc, id asc
        limit 1
      `,
      optionalRows(
        'position_episodes',
        sql`
        select id, account_key, symbol, status, quantity, average_cost, opened_at, closed_at, next_review_at, thesis_id,
               invalidation_price, invalidation_note,
               nullif(btrim(coalesce(meta->>'untagged', '')), '') as untagged
        from public.position_episodes
        where status in ('proposed', 'open', 'closing', 'closed')
        order by opened_at desc nulls last, symbol
        limit 400
      `,
      ),
      sql`
        select symbol, quantity, average_buy_price, last_price, observed_at, account_last4
        from public.portfolio_exposure
        where account_last4 = ${AGENTIC_LAST4}
          and observed_at = (
            select max(observed_at)
            from public.portfolio_exposure
            where account_last4 = ${AGENTIC_LAST4}
          )
        order by quantity desc, symbol
      `,
      optionalRows(
        'trade_intents',
        sql`
        select id, account_key, symbol, side, status, mode, notional, quantity, order_type,
               broker_order_id, created_at, updated_at
        from public.trade_intents
        order by created_at desc
        limit 200
      `,
      ),
      sql`
        select id, thesis_id, symbol, side, notional, order_type, status, rationale, created_at
        from public.trade_proposals
        order by created_at desc, id desc
        limit 40
      `,
      optionalRows(
        'broker_fills',
        sql`
        select id, trade_intent_id, quantity, price, executed_at
        from public.broker_fills
        order by executed_at desc
        limit 200
      `,
      ),
      sql`
        select id, title, summary, insight_type, novelty, confidence, status
        from public.insights
        order by updated_at desc, id desc
        limit 40
      `,
      sql`
        select id, thesis_id, statement, target_date::text as target_date, probability, status
        from public.predictions
        order by updated_at desc, id desc
      `,
      sql`
        select id, control_key, scope, control_type, threshold_json::text as threshold_json,
               enforcement_level, status
        from public.risk_controls
        order by control_key
      `,
      sql`
        select id, thesis_id, kind, name, description, status, match_threshold, auto_promote_sources
        from public.ontology_themes
        order by status, name
      `,
      sql`
        select symbol, status, mention_count, source_count, first_seen_at, last_seen_at
        from public.symbols
        order by source_count desc, mention_count desc
        limit 300
      `,
      sql`
        select id, candidate_type, candidate_key, proposed_theme_id, proposed_label,
               proposed_description, score, evidence_count, source_count, status,
               last_seen_at, review_note, public.listed_equity(ontology_candidates) as listed_equity
        from public.ontology_candidates
        order by candidate_type, status, score desc, source_count desc, id desc
        limit 200
      `,
      sql`
        select id, actor_id, entity_type, entity_key, action, created_at
        from public.ontology_management_actions
        order by created_at desc, id desc
        limit 100
      `,
      sql`select count(*)::int as n from public.graph_nodes where node_type = 'source'`,
      sql`select count(*)::int as n from public.symbols`,
      sql`select count(*)::int as n from public.research_queue where status = 'open'`,
      sql`select count(*)::int as n from public.strategy_tests where status = 'killed'`,
      sql`select count(*)::int as n from public.strategy_tests where status = 'survived'`,
      sql`select count(*)::int as n from public.strategy_tests where status = 'retired'`,
      sql`select count(*)::int as n from public.test_scenarios`,
      optionalRows(
        'open_positions',
        sql`select count(*)::int as n from public.position_episodes where status in ('proposed', 'open', 'closing')`,
      ),
      optionalRows(
        'queued_tasks',
        sql`select count(*)::int as n from public.cloud_tasks where status in ('queued', 'running')`,
      ),
    ]);

    const [prediction, meme, team, scorecard, watchdog, earnings, lessonWaits, shadows, clipDispositions, owedClosedClips, benchmarkRows, paperRows, orreryRows] = await Promise.all([
      loadPredictionMarkets(sql),
      loadMemeCoins(sql),
      loadTeam(sql),
      loadScorecard(sql),
      loadWatchdog(sql),
      loadEarnings(sql),
      loadLessonWaits(sql),
      loadShadows(sql),
      loadClipDispositions(sql),
      loadOwedClosedClips(sql),
      loadBenchmarkCloses(sql),
      loadPaperSignals(sql),
      loadOrrery(sql),
    ]);
    return {
      ...withScorecard(assembleDesk('postgres', decorateDesk(theses, symbols, {
      beliefs: mapBeliefs(beliefs),
      evidence: mapEvidence(evidence),
      scores: mapScores(scores),
      relations: mapRelations(relations),
      runs: mapRuns(runs),
      cloud_runs: mapCloudRuns(cloudRuns),
      cloud_tasks: mapCloudTasks(cloudTasks),
      automations: mapAutomations(automations),
      catalysts: mapCatalysts(catalysts),
      queue: mapQueue(queue),
      lessons: mapLessons(lessons),
      postmortems: mapPostmortems(postmortems),
      cycles: mapCycles(cycles),
      tests: mapTests(tests),
      backtest_artifacts: mapBacktestArtifacts(artifacts),
      scenarios: mapScenarios(scenarios),
      agent_runs: mapAgentRuns(agentRuns),
      ...bookFields(accountLatest, accountFirst, positions, exposures),
      intents: mapIntents(intents),
      proposals: mapProposals(proposals),
      fills: mapFills(fills),
      insights: mapInsights(insights),
      predictions: mapPredictions(predictions),
      risk_controls: mapRiskControls(riskControls),
      ontology_themes: mapThemes(themes),
      ontology_symbols: mapOntologySymbols(ontologySymbols),
      ontology_candidates: mapCandidates(candidates),
      ontology_actions: mapOntologyActions(actions),
      counts: {
        sources: mapCount(sourceCount),
        symbols: mapCount(symbolCount),
        open_research: mapCount(openResearch),
        tests_killed: mapCount(testsKilled),
        tests_survived: mapCount(testsSurvived),
        tests_retired: mapCount(testsRetired),
        scenario_cells: mapCount(scenarioCells),
        open_positions: mapCount(openPositions),
        queued_tasks: mapCount(queuedTasks),
      },
      clip_dispositions: mapClipDispositions(clipDispositions),
      owed_closed_clips: mapOwedClosedClips(owedClosedClips),
    }, prediction, meme, team)), scorecard, watchdog, earnings),
      lesson_waits: mapLessonWaits(lessonWaits),
      shadows: mapShadowCandidates(shadows),
      benchmarks: mapBenchmarkCloses(benchmarkRows),
      paper_signals: mapPaperSignals(paperRows),
      orrery: orreryRows,
      clip_dispositions: mapClipDispositions(clipDispositions),
      owed_closed_clips: mapOwedClosedClips(owedClosedClips),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Score columns land in migration 20261019220000. Before that, the select
 * fails and the Book line stays off. The rest of the desk still loads.
 */
async function loadOwedClosedClips(sql: Sql): Promise<JsonObjectRow[]> {
  try {
    return await sql`
      select episode_id::text, symbol, closed_at, due_at, overdue
      from public.v_owed_closed_clip_feedback
      order by due_at asc nulls last, closed_at asc, symbol asc
    ` as JsonObjectRow[];
  } catch (error) {
    console.error(JSON.stringify({
      event: 'ledger_view_skipped',
      view: 'v_owed_closed_clip_feedback',
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return [];
  }
}

async function loadClipDispositions(sql: Sql): Promise<JsonObjectRow[]> {
  try {
    return await sql`
      select episode_id::text, reason, lesson_id
      from public.closed_clip_dispositions
    ` as JsonObjectRow[];
  } catch (error) {
    console.error(JSON.stringify({
      event: 'ledger_view_skipped',
      view: 'closed_clip_dispositions',
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return [];
  }
}

async function loadShadows(sql: Sql): Promise<JsonObjectRow[]> {
  return viewRows('v_shadow_candidates', sql`
    select candidate_key, lesson_id, test_id, thesis_id, steward, kind,
           checked, flagged, n, mean_delta_pct, lcb_delta_pct, clips_to_decide, promotable
    from public.v_shadow_candidates
    order by lesson_id
  `) as Promise<JsonObjectRow[]>;
}

async function loadLessonWaits(sql: Sql): Promise<JsonObjectRow[]> {
  try {
    return await sql`
      select lesson_id, thesis_id, test_id, test_status, age_days,
             failure_reason, wait_kind, days_since_resolved, seed_reason
      from public.v_open_lesson_tests
      order by lesson_id
    ` as JsonObjectRow[];
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!/42703|does not exist/i.test(message)) {
      return viewRows('v_open_lesson_tests', Promise.reject(error)) as Promise<JsonObjectRow[]>;
    }
    console.error(JSON.stringify({
      event: 'ledger_lesson_waits_kind_absent',
      error: message,
    }));
    return viewRows('v_open_lesson_tests', sql`
      select lesson_id, thesis_id, test_id, test_status, age_days
      from public.v_open_lesson_tests
      order by lesson_id
    `) as Promise<JsonObjectRow[]>;
  }
}

async function loadOrrery(sql: Sql) {
  const read = async (label: string, query: Promise<unknown>) => {
    try {
      return (await query) as Record<string, unknown>[];
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (isPostgresPermissionDenied(message) || isPostgresUndefinedRelation(message) || /42703/.test(message)) {
        console.error(JSON.stringify({ event: 'ledger_view_skipped', view: label, error: message }));
        return null;
      }
      throw error;
    }
  };
  const [lotMarks, riskState, riskLog, bookDaily, narration, timeline, letters, paperRules, sessionMarks] = await Promise.all([
    read('lot_daily_marks', sql`select lot_id::text, symbol, session_date::text, open, high, low, close, prev_close, day_change_pct, distance_to_stop_pct, unrealized_pnl, risk_to_stop, quantity, ratchet_stage, line_price from public.lot_daily_marks order by session_date desc, lot_id desc limit 720`),
    read('lot_risk_state', sql`select lot_id::text, symbol, ratchet_stage, line_price, line_reason, high_water_price, risk_to_stop_usd, is_earnings_hold, seat_index, changed_at from public.lot_risk_state order by changed_at desc limit 200`),
    read('lot_risk_state_log', sql`select lot_id::text, session_date::text, symbol, ratchet_stage, line_price, line_reason, high_water_price from public.lot_risk_state_log order by session_date desc limit 200`),
    read('book_daily_state', sql`select steward, session_date::text, nav, cash, deployed_pct, open_risk, hwm, drawdown_pct, open_lots, realized_pnl_day, spy_close, unit, as_of from public.book_daily_state order by session_date desc limit 400`),
    read('agent_narration', sql`select id::text, ts, steward, kind, text, symbol, related_ids, refs from public.agent_narration where published order by ts desc limit 240`),
    read('v_decision_timeline', sql`select kind, action, at, steward, symbol, detail, ref_table, ref_id, lot_id::text, pass_reason, horizon_price, horizon_at, mark_1, mark_5, mark_20 from public.v_decision_timeline order by at desc limit 400`),
    read('daily_letter', sql`select steward, session_date::text, body, numbers, published_at from public.daily_letter order by session_date desc limit 60`),
    read('paper_rule_daily', sql`select rule_id, session_date::text, signals_n, paper_return, cumulative_return, holdout_flag from public.paper_rule_daily order by session_date desc limit 400`),
    read('decision_session_marks', sql`select decision_id::text, sessions, session_date::text, close, observed_at from public.decision_session_marks order by observed_at desc limit 400`),
  ]);
  return orreryBundle({
    lotMarks, riskState, riskLog, bookDaily, narration, timeline, letters, paperRules, sessionMarks,
  });
}

async function loadBenchmarkCloses(sql: Sql): Promise<JsonObjectRow[]> {
  try {
    return await viewRows('benchmark_closes', sql`
      select symbol, session_date::text, close
      from public.benchmark_closes
      where symbol = 'SPY'
      order by session_date desc
      limit 1000
    `) as JsonObjectRow[];
  } catch (error) {
    console.error(JSON.stringify({
      event: 'ledger_view_skipped',
      view: 'benchmark_closes',
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return [];
  }
}

async function loadPaperSignals(sql: Sql): Promise<JsonObjectRow[]> {
  try {
    return await viewRows('quantanamo_paper_signals', sql`
      select session_date::text, rule_id, symbol, action, paper_price
      from public.quantanamo_paper_signals
      order by session_date asc
      limit 500
    `) as JsonObjectRow[];
  } catch (error) {
    console.error(JSON.stringify({
      event: 'ledger_view_skipped',
      view: 'quantanamo_paper_signals',
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return [];
  }
}

async function loadEarnings(sql: Sql): Promise<JsonObjectRow[]> {
  try {
    return await viewRows('equity_implied_moves', sql`
      select lot_id::text, symbol, report_date::text, report_timing, reported,
             straddle_price, underlying_price, expiry_date::text, expiry_gap_days, expiry_loose,
             realized_open_gap, realized_close_to_close, realized_implied_ratio,
             line_jumped, score_missing_reason
      from public.equity_implied_moves
      order by symbol
    `) as JsonObjectRow[];
  } catch (error) {
    console.error(JSON.stringify({
      event: 'ledger_view_skipped',
      view: 'equity_implied_moves',
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return [];
  }
}

/** Read-only views; a ledger without them (or without the grant) serves empty rows. */
async function viewRows(label: string, query: Promise<unknown>): Promise<Record<string, unknown>[]> {
  try {
    return (await query) as unknown as Record<string, unknown>[];
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (isPostgresPermissionDenied(message) || isPostgresUndefinedRelation(message)) {
      console.error(JSON.stringify({ event: 'ledger_view_skipped', view: label, error: message }));
      return [];
    }
    throw error;
  }
}

/** Same columns as ledger-live SCORECARD_QUERIES (operator direct-Postgres path). */
async function loadScorecard(sql: Sql): Promise<StewardScorecardPayload> {
  const [stewards, weekly, trend, theses, forecast, gates] = await Promise.all([
    viewRows('v_steward_scorecard', sql`select * from public.v_steward_scorecard order by sort_order`),
    viewRows('v_steward_scorecard_weekly', sql`
      select steward, unit, week_start, iso_week, is_current, trades, priced_trades, wins, hit_rate, realized_pnl
      from public.v_steward_scorecard_weekly
      order by week_start desc, steward asc
      limit 60
    `),
    viewRows('v_steward_trend', sql`
      select steward, recent_n, prior_n, recent_expectancy, prior_expectancy, thin, direction
      from public.v_steward_trend
    `),
    viewRows('v_thesis_scorecard', sql`
      select thesis_id, name, steward, stated_confidence, results_confidence, outcome_implied_confidence, confidence_gap,
             priced_trades, wins, miscalibrated, thin,
             backtest_tests, backtest_trades, backtest_weight, backtest_mean_ret, backtest_effect,
             calibration_basis, expected_wins, expected_win_rate, calibration_trades, calibration_p
      from public.v_thesis_scorecard
      order by priced_trades desc
    `),
    viewRows('v_decision_brier_vs_market', sql`
      select steward, decision, thesis_id, all_theses, n, brier, market_brier, brier_gap, skill, thin, excluded_no_book
      from public.v_decision_brier_vs_market
      order by steward, decision, all_theses desc, thesis_id nulls last
    `),
    viewRows('v_gate_report', sql`
      select steward,gate,skips,scored,would_have_won,would_have_won_rate,mean_outcome_pct,verdict,thesis_id,at_stake_pnl,unit,sd_outcome_pct,more_needed
      from public.v_gate_report
      order by steward, scored desc, skips desc, gate
    `),
  ]);
  return mapStewardScorecard({ stewards, weekly, trend, theses, forecast, gates });
}

async function loadWatchdog(sql: Sql): Promise<LedgerWatchdog> {
  const [summary, breaches, missing, issues] = await Promise.all([
    viewRows('v_ledger_watchdog', sql`select * from public.v_ledger_watchdog`),
    viewRows('v_invalidation_breaches', sql`
      select steward, lot_table, lot_id, instrument, unit, thesis_id, invalidation_price, mark, mark_at,
             mark_age_minutes, action_hint, mark_session, first_seen_at, breach_age_minutes,
             check_count, escalated, escalation, sentence
      from public.v_invalidation_breaches
      order by mark_at desc
      limit ${WATCHDOG_LIST_LIMIT}
    `),
    viewRows('v_open_lots_missing_invalidation', sql`
      select steward, lot_table, lot_id, instrument, unit, thesis_id, mark, mark_at, opened_at
      from public.v_open_lots_missing_invalidation
      order by opened_at asc
      limit ${WATCHDOG_LIST_LIMIT}
    `),
    viewRows('v_ledger_integrity', sql`
      select check_name, severity, steward, ref_table, ref_id, instrument, detail, at
      from public.v_ledger_integrity
      order by at desc nulls last
      limit ${WATCHDOG_LIST_LIMIT}
    `),
  ]);
  return mapLedgerWatchdog({ summary, breaches, missing, issues });
}

async function loadPredictionMarkets(sql: Sql): Promise<PredictionMarketsPayload> {
  try {
    const present = await sql`select to_regclass('public.pm_markets') is not null as ok`;
    if (!present[0]?.ok) return emptyPredictionMarkets();
    const [markets, positions, orders, fills, pnl, pnlFirst, notes] = await Promise.all([
      sql`
        select id, venue, slug, question, status, close_time, last_yes, last_no,
               last_marked_at, thesis_id, rules_summary
        from public.pm_markets
        order by close_time nulls last, updated_at desc
        limit 200
      `,
      sql`
        select id, market_id, account_key, thesis_id, outcome, status, quantity,
               average_cost, mark, mark_at, opened_at, closed_at, thesis_text,
               invalidation_price, invalidation_note,
               nullif(btrim(coalesce(meta->>'untagged', '')), '') as untagged
        from public.pm_positions
        order by updated_at desc
        limit 200
      `,
      sql`
        select id, market_id, thesis_id, outcome, side, order_type, size, price,
               status, mode, venue_order_id, submitted_at, created_at
        from public.pm_orders
        order by created_at desc
        limit 200
      `,
      sql`
        select id, order_id, position_id, outcome, side, quantity, price, executed_at
        from public.pm_fills
        order by executed_at desc
        limit 200
      `,
      sql`
        select id, account_key, as_of, realized, unrealized, fees, cash, equity, notes
        from public.pm_pnl
        order by as_of desc, id desc
        limit 200
      `,
      sql`
        select id, account_key, as_of, realized, unrealized, fees, cash, equity, notes
        from public.pm_pnl
        order by as_of asc, id asc
        limit 1
      `,
      sql`
        select id, market_id, thesis_id, note_type, title, body, created_at
        from public.pm_notes
        order by created_at desc
        limit 80
      `,
    ]);
    const pmWindow = attachPnlStart(
      pnl as unknown as Record<string, unknown>[],
      (pnlFirst[0] as Record<string, unknown> | undefined) ?? null,
      PNL_TAIL_LIMIT,
    );
    return mapPredictionMarkets({
      markets: markets as unknown as Record<string, unknown>[],
      positions: positions as unknown as Record<string, unknown>[],
      orders: orders as unknown as Record<string, unknown>[],
      fills: fills as unknown as Record<string, unknown>[],
      pnl: pmWindow.pnl,
      pnl_start: pmWindow.pnl_start,
      notes: notes as unknown as Record<string, unknown>[],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (isPostgresPermissionDenied(message) || isPostgresUndefinedRelation(message)) {
      console.error(JSON.stringify({ event: 'prediction_ledger_skipped', error: message }));
      return emptyPredictionMarkets();
    }
    throw error;
  }
}

async function loadTeam(sql: Sql): Promise<DeskTeamPayload> {
  try {
    const present = await sql`select to_regclass('public.desk_agents') is not null as ok`;
    if (!present[0]?.ok) return assembleTeam(emptyTeam());
    const [agents, domains, stewards, accounts] = await Promise.all([
      sql`
        select id, slug, display_name, role_title, charter, accent, avatar_key,
               status, heartbeat_at, sort_order, meta
        from public.desk_agents
        order by sort_order, slug
      `,
      sql`
        select id, slug, name, kind, description, accent, status, sort_order, meta
        from public.desk_domains
        order by sort_order, slug
      `,
      sql`
        select id, domain_id, agent_id, is_primary, assigned_at, ended_at, note
        from public.desk_domain_stewards
        where ended_at is null
        order by assigned_at, id
      `,
      sql`
        select id, domain_id, account_key, label, currency, status
        from public.desk_accounts
        order by account_key
      `,
    ]);
    return assembleTeam({
      agents: agents as unknown as Record<string, unknown>[],
      domains: domains as unknown as Record<string, unknown>[],
      stewards: stewards as unknown as Record<string, unknown>[],
      accounts: accounts as unknown as Record<string, unknown>[],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (isPostgresPermissionDenied(message) || isPostgresUndefinedRelation(message)) {
      console.error(JSON.stringify({ event: 'team_ledger_skipped', error: message }));
      return assembleTeam(emptyTeam());
    }
    throw error;
  }
}

async function loadMemeCoins(sql: Sql): Promise<MemeCoinsPayload> {
  try {
    // Empty arrays with tables present usually means GRANT without
    // quantanamo_worker_select RLS. Permission errors log as
    // meme_ledger_skipped; silent empty is RLS.
    const present = await sql`select to_regclass('public.meme_tokens') is not null as ok`;
    if (!present[0]?.ok) return emptyMemeCoins();
    const [tokens, positions, orders, fills, pnl, pnlFirst, notes] = await Promise.all([
      sql`
        select id, venue, mint, symbol, name, status, bonding_curve_status, graduated_at,
               last_price_sol, last_mcap_sol, last_marked_at, thesis_id, kill_criteria
        from public.meme_tokens
        order by updated_at desc
        limit 200
      `,
      sql`
        select id, token_id, account_key, thesis_id, status, quantity,
               average_cost_sol, mark_sol, mark_at, opened_at, closed_at, thesis_text,
               invalidation_price, invalidation_note,
               nullif(btrim(coalesce(meta->>'untagged', '')), '') as untagged
        from public.meme_positions
        order by updated_at desc
        limit 200
      `,
      sql`
        select id, token_id, account_key, thesis_id, side, order_type, size_sol, size_tokens,
               price_sol, status, mode, venue_order_id, submitted_at, created_at
        from public.meme_orders
        order by created_at desc
        limit 200
      `,
      sql`
        select id, order_id, position_id, account_key, side, quantity, price_sol, fee_sol, executed_at
        from public.meme_fills
        order by executed_at desc
        limit 200
      `,
      sql`
        select id, account_key, as_of, realized, unrealized, fees, cash_sol, equity_sol, notes
        from public.meme_pnl
        order by as_of desc, id desc
        limit 200
      `,
      sql`
        select id, account_key, as_of, realized, unrealized, fees, cash_sol, equity_sol, notes
        from public.meme_pnl
        order by as_of asc, id asc
        limit 1
      `,
      sql`
        select id, token_id, thesis_id, note_type, title, body, created_at
        from public.meme_notes
        order by created_at desc
        limit 80
      `,
    ]);
    const memeWindow = attachPnlStart(
      pnl as unknown as Record<string, unknown>[],
      (pnlFirst[0] as Record<string, unknown> | undefined) ?? null,
      PNL_TAIL_LIMIT,
    );
    return mapMemeCoins({
      tokens: tokens as unknown as Record<string, unknown>[],
      positions: positions as unknown as Record<string, unknown>[],
      orders: orders as unknown as Record<string, unknown>[],
      fills: fills as unknown as Record<string, unknown>[],
      pnl: memeWindow.pnl,
      pnl_start: memeWindow.pnl_start,
      notes: notes as unknown as Record<string, unknown>[],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (isPostgresPermissionDenied(message) || isPostgresUndefinedRelation(message)) {
      console.error(JSON.stringify({ event: 'meme_ledger_skipped', error: message }));
      return emptyMemeCoins();
    }
    throw error;
  }
}
