/**
 * GET-only live desk reader for grasshopper-desk.
 * The public Worker has no JWT secret and no service_role. This function
 * SELECTs desk_public_reader tables and returns one bundle. Writes are 405.
 */
import {
  type BundleSlot,
  type LedgerFreshness,
  DESK_HEALTH_WAIT_HEADER,
  HEALTH_REFRESH_WAIT_MS,
  bundleResponse,
  claimDeskRefresh,
  markDeskRefreshFailed,
  pollNewerBundle,
  readDeskBundle,
  readLedgerFreshness,
  saveDeskBundle,
  scheduleBundleRefresh,
  waitForDeskBundle,
} from './bundle-cache.ts';
import { attachPnlStart, PNL_TAIL_LIMIT } from './pnl-inception.ts';
import {
  clipPublicNote,
  projectPublicTests,
  PUBLIC_NOTE_CHARS,
  PUBLIC_SUMMARY_QUERY,
  PUBLIC_TEST_QUERY,
  slimPublicArtifacts,
} from './public-tests.ts';

/**
 * authenticator's statement_timeout is 8s. About fifty reads at once push
 * the heavy views into that ceiling, and a core miss 503s the phone.
 * Keep a few in flight so each one finishes, and serve desk_public_bundle
 * instead of waiting on the fan-out.
 */
export const DESK_REST_CONCURRENCY = 4;

const ALLOWED_TABLES = new Set([
  'theses', 'thesis_symbols', 'thesis_evidence', 'thesis_scores', 'thesis_relations', 'runs',
  'cloud_runs', 'cloud_tasks', 'codex_automations', 'catalysts', 'research_queue', 'research_lessons',
  'postmortems', 'research_cycles', 'strategy_tests', 'test_scenarios', 'backtest_artifacts', 'agent_runs',
  'account_snapshots', 'position_episodes', 'portfolio_exposure', 'trade_intents', 'trade_proposals',
  'broker_fills', 'insights', 'predictions', 'risk_controls', 'ontology_themes', 'symbols',
  'ontology_candidates', 'ontology_management_actions',
  'pm_markets', 'pm_positions', 'pm_orders', 'pm_fills', 'pm_pnl', 'pm_notes',
  'meme_tokens', 'meme_positions', 'meme_orders', 'meme_fills', 'meme_pnl', 'meme_notes',
  'desk_agents', 'desk_domains', 'desk_domain_stewards', 'desk_accounts',
  'belief_updates', 'active_playbook_rules', 'thesis_domains', 'closed_clip_dispositions',
  // Outcome ledger scorecard (security_invoker views; read-only).
  'v_steward_scorecard', 'v_steward_scorecard_weekly', 'v_steward_trend', 'v_thesis_scorecard',
  'v_decision_brier_vs_market',
  'v_gate_report',
  // Ledger watchdog backstop (security_invoker views; read-only).
  'v_ledger_watchdog', 'v_invalidation_breaches', 'v_open_lots_missing_invalidation', 'v_ledger_integrity',
  // Earnings print beside each open equity lot. Optional until migration 20261019220000.
  'equity_implied_moves', 'v_equity_earnings_scorecard',
  // Official SPY closes and paper signals. Service role reads them. desk_public_reader is not granted.
  'benchmark_closes', 'quantanamo_paper_signals',
  // Orrery series. Service role reads them. desk_public_reader is not granted.
  'lot_daily_marks', 'lot_risk_state', 'lot_risk_state_log', 'book_daily_state',
  'agent_narration', 'daily_letter', 'paper_rule_daily', 'decision_session_marks',
  'v_decision_timeline',
  // Open lessons and the test each one waits on. Optional until migration 20261020180000.
  'v_open_lesson_tests',
  // Shadow candidates and the earnings sheet label. Optional until migration 20261023180000.
  'v_shadow_candidates', 'v_earnings_sheet', 'v_earnings_sheet_coverage',
  // Same rows as private.owed_closed_clip_feedback. Optional until that view is applied.
  'v_owed_closed_clip_feedback',
]);

const TABLE_RE = /^\/rest\/v1\/([a-z0-9_]+)$/;
const AGENTIC_LAST4 = '7638';

/**
 * Slim /bundle/public keys. Omit a key here and the Worker hydrates [].
 * Tests stay as a measured line (name, status, per-trade result). The select
 * below does not pull parameter bags, blotters, curves, or full summaries.
 */
const PUBLIC_KEYS = new Set([
  'theses', 'symbols', 'beliefs', 'lessons',
  'runs', 'cloudRuns', 'automations',
  'cycles', 'tests', 'artifacts', 'scenarios',
  'accountLatest', 'accountFirst', 'positions', 'exposures', 'intents', 'fills',
  'themes', 'candidates',
]);

/** Pending window before the phone cap of 40. Memberships sort first, so 72 still fills the queue. */
const PUBLIC_CANDIDATE_FETCH = 72;
/**
 * Recent marks for the phone liveline. When this window is full, `pnl_start`
 * is the ledger's earliest row — kept off the tail so chart density stays.
 * Operator `/bundle` uses PNL_TAIL_LIMIT and the same inception read.
 */
const PUBLIC_PNL_LIMIT = 28;
const PM_PNL_COLS = 'id,account_key,as_of,realized,unrealized,fees,cash,equity,notes';
const PM_PNL_PUBLIC_COLS = 'id,account_key,as_of,realized,unrealized,fees,cash,equity';
const MEME_PNL_COLS = 'id,account_key,as_of,realized,unrealized,fees,cash_sol,equity_sol,notes';
const MEME_PNL_PUBLIC_COLS = 'id,account_key,as_of,realized,unrealized,fees,cash_sol,equity_sol';
const PUBLIC_NOTE_LIMIT = 24;
const PUBLIC_NOTE_BODY = 200;
/** NAV / liveline window. Inception is a 1-row read only when this window is full. */
const PUBLIC_ACCOUNT_LIMIT = 56;
const PUBLIC_ORDER_LIMIT = 48;
const PUBLIC_FILL_LIMIT = 40;
/** Above the Theses rationale cap (180) so truncate-and-match still agrees. */
const PUBLIC_TEXT = 220;
const PUBLIC_RECENT_MS = 21 * 24 * 60 * 60 * 1000;

/**
 * PostgREST max_rows is 1000 (supabase/config.toml). Stay under it.
 * Newest first, so a silent cap cannot drop the recent sessions the way SPY did.
 */
const ORRERY_QUERIES = {
  lotMarks: 'lot_daily_marks?select=lot_id,symbol,session_date,open,high,low,close,prev_close,day_change_pct,distance_to_stop_pct,unrealized_pnl,risk_to_stop,quantity,ratchet_stage,line_price&order=session_date.desc,lot_id.desc&limit=720',
  riskState: 'lot_risk_state?select=lot_id,symbol,ratchet_stage,line_price,line_reason,high_water_price,risk_to_stop_usd,is_earnings_hold,seat_index,changed_at&order=changed_at.desc&limit=200',
  riskLog: 'lot_risk_state_log?select=lot_id,session_date,symbol,ratchet_stage,line_price,line_reason,high_water_price&order=session_date.desc,lot_id.desc&limit=200',
  bookDaily: 'book_daily_state?select=steward,session_date,nav,cash,deployed_pct,open_risk,hwm,drawdown_pct,open_lots,realized_pnl_day,spy_close,unit,as_of&order=session_date.desc,steward.asc&limit=400',
  narration: 'agent_narration?select=id,ts,steward,kind,text,symbol,related_ids,refs&published=eq.true&order=ts.desc&limit=240',
  timeline: 'v_decision_timeline?select=kind,action,at,steward,symbol,detail,ref_table,ref_id,lot_id,pass_reason,horizon_price,horizon_at,mark_1,mark_5,mark_20&order=at.desc&limit=400',
  letters: 'daily_letter?select=steward,session_date,body,numbers,published_at&order=session_date.desc&limit=60',
  paperRules: 'paper_rule_daily?select=rule_id,session_date,signals_n,paper_return,cumulative_return,holdout_flag&order=session_date.desc,rule_id.asc&limit=400',
  sessionMarks: 'decision_session_marks?select=decision_id,sessions,session_date,close,observed_at&order=observed_at.desc&limit=400',
} as const;
const ACCOUNT_COLS = 'observed_at,account_label,total_value,equity_value,cash,buying_power,source';
const AGENTIC_FILTER = 'account_label=ilike.*Agentic*';

/**
 * Tables the phone treats as the book. A miss here is an outage: an empty
 * section would publish 0 lots, a wrong NAV, or 0 invalidation breaches as live.
 *
 * Equity book and NAV: position_episodes, portfolio_exposure, account_snapshots
 * (accountLatest, accountFirst, and the public window). Fills and intents feed
 * the tape the book is reconciled against. Theses and thesis_symbols bind lots.
 * risk_controls is the full-bundle rail list (the public slim path does not select it).
 *
 * Open lots and invalidation lines on the other sleeves: pm_markets, pm_positions,
 * meme_tokens, meme_positions. assembleDeskBookHealth and assembleBookHoldings
 * read those rows for stale marks, resolved-but-open tickets, and the line.
 *
 * Breach math: v_ledger_watchdog (counts, including open lots and breaches),
 * v_invalidation_breaches, v_open_lots_missing_invalidation, v_ledger_integrity
 * (line at or below cost). watchdogHealthSummary and deskHealthSummary read
 * that mapped watchdog. A timeout must not become available:false and 0 breaches.
 *
 * learningPulseSummary's open-lot counts come from those same holdings. Lessons,
 * cycles, beliefs, scorecard, and ontology stay outside this set.
 */
export const CORE_LEDGER_TABLES = [
  'position_episodes',
  'portfolio_exposure',
  'account_snapshots',
  'broker_fills',
  'trade_intents',
  'theses',
  'thesis_symbols',
  'risk_controls',
  'pm_markets',
  'pm_positions',
  'meme_tokens',
  'meme_positions',
  'v_ledger_watchdog',
  'v_invalidation_breaches',
  'v_open_lots_missing_invalidation',
  'v_ledger_integrity',
] as const;

const CORE_TABLES = new Set<string>(CORE_LEDGER_TABLES);

/** Same columns as apps/dashboard/lib/ledger-live.ts LESSON_WAITS_QUERY. A 400 falls back to the five original columns. */
const LESSON_WAITS_QUERY =
  'v_open_lesson_tests?select=lesson_id,thesis_id,test_id,test_status,age_days,failure_reason,wait_kind,days_since_resolved,seed_reason&order=lesson_id.asc';
const LESSON_WAITS_QUERY_LEGACY =
  'v_open_lesson_tests?select=lesson_id,thesis_id,test_id,test_status,age_days&order=lesson_id.asc';

const SHADOWS_QUERY =
  'v_shadow_candidates?select=candidate_key,lesson_id,test_id,thesis_id,steward,kind,checked,flagged,n,mean_delta_pct,lcb_delta_pct,clips_to_decide,promotable&order=lesson_id.asc';

const EARNINGS_QUERY =
  'equity_implied_moves?select=lot_id,symbol,report_date,report_timing,reported,straddle_price,underlying_price,expiry_date,expiry_gap_days,expiry_loose,realized_open_gap,realized_close_to_close,realized_implied_ratio,line_jumped,score_missing_reason&order=symbol.asc';

const ACTIVE_PLAYBOOK_RULES_QUERY =
  'active_playbook_rules?select=id,thesis_id,domain_id,agent_id,prior_confidence,new_confidence,rationale,observed_at,rules,steward,research_lesson_id&order=observed_at.desc,id.desc&limit=1000';
const OTHER_BELIEFS_QUERY =
  'belief_updates?select=id,thesis_id,domain_id,agent_id,prior_confidence,new_confidence,rationale,observed_at,meta&or=(meta->>kind.is.null,meta->>kind.neq.playbook_rule)&order=observed_at.desc,id.desc&limit=80';

const REQUIRED: Array<[string, string]> = [
  ['theses', 'theses?select=id,name,summary,status,confidence,stated_confidence,results_confidence,time_horizon,stance,variant_perception,falsifier,created_at,updated_at&order=confidence.desc,name.asc'],
  ['symbols', 'thesis_symbols?select=thesis_id,symbol,role&order=weight_hint.desc,symbol.asc'],
  ['beliefs', OTHER_BELIEFS_QUERY],
  ['evidence', 'thesis_evidence?select=id,thesis_id,evidence_type,direction,summary,source_url,confidence,created_at&order=created_at.desc,id.desc&limit=200'],
  ['scores', 'thesis_scores?select=id,thesis_id,scored_at,confidence,momentum,evidence_quality,catalyst_strength,portfolio_fit,risk,notes&order=scored_at.desc,id.desc&limit=400'],
  ['relations', 'thesis_relations?select=src_thesis_id,dst_thesis_id,relation_type,strength,rationale'],
  ['runs', 'runs?select=id,run_type,started_at,completed_at,notes&order=started_at.desc,id.desc&limit=80'],
  ['cloudRuns', 'cloud_runs?select=id,trigger_key,trigger_source,market_slot,mode,status,scheduled_for,started_at,completed_at,error_text,summary&order=created_at.desc&limit=40'],
  ['cloudTasks', 'cloud_tasks?select=id,run_id,task_type,entity_type,entity_key,status,attempt_count,error_text,queued_at,started_at,completed_at&order=queued_at.desc&limit=60'],
  ['automations', 'codex_automations?select=id,name,status,rrule,model,next_run_at,last_run_at&order=status.asc,name.asc'],
  ['catalysts', 'catalysts?select=id,thesis_id,symbol,catalyst_type,event_date,summary,source,status,created_at&order=event_date.asc,created_at.desc'],
  ['queue', 'research_queue?select=id,priority,status,topic,reason,source,created_at,updated_at&order=priority.desc,created_at.desc'],
  ['lessons', 'research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,episode_id,retired_at,seed_kept_at,created_at&order=created_at.desc,id.desc'],
  ['postmortems', 'postmortems?select=id,trade_proposal_id,thesis_id,created_at,outcome,lesson&order=created_at.desc,id.desc&limit=40'],
  ['cycles', 'research_cycles?select=id,external_key,thesis_id,hypothesis,preregistered_outcome,preregistered_at,stage,status,iteration,market_regime&order=updated_at.desc,id.desc'],
  ['tests', 'strategy_tests?select=id,external_key,cycle_id,variant_label,status,total_return,max_drawdown,deflated_sharpe,cost_multiplier,stress_regime,failure_reason,autopsy,tested_at,price_source,window_start,window_end,symbols,params_json&order=tested_at.desc,id.desc'],
  ['artifacts', 'backtest_artifacts?select=id,test_id,thesis_id,artifact_kind,title,mime_type,payload_json,storage_bucket,storage_path,source,created_at&order=created_at.desc,id.desc'],
  ['scenarios', 'test_scenarios?select=id,test_id,scenario_key,market_regime,cost_multiplier,outcome,metric_value,breach_type&order=tested_at.desc,id.desc'],
  ['agentRuns', 'agent_runs?select=id,cycle_id,agent_role,independence_group,price_blinded,status,summary,created_at&order=created_at.desc,id.desc'],
  ['accountLatest', 'account_snapshots?select=observed_at,account_label,total_value,equity_value,cash,buying_power,source&account_label=ilike.*Agentic*&order=observed_at.desc,id.desc&limit=200'],
  ['accountFirst', 'account_snapshots?select=observed_at,account_label,total_value,equity_value,cash,buying_power,source&account_label=ilike.*Agentic*&order=observed_at.asc,id.asc&limit=1'],
  ['positions', 'position_episodes?select=id,account_key,symbol,status,quantity,average_cost,opened_at,closed_at,next_review_at,thesis_id,invalidation_price,invalidation_note,untagged:meta->>untagged&status=in.(proposed,open,closing,closed)&order=opened_at.desc.nullslast,symbol.asc&limit=400'],
  ['exposures', `portfolio_exposure?select=symbol,quantity,average_buy_price,last_price,observed_at,account_last4&account_last4=eq.${AGENTIC_LAST4}&order=observed_at.desc,quantity.desc&limit=80`],
  ['intents', 'trade_intents?select=id,account_key,symbol,side,status,mode,notional,quantity,order_type,broker_order_id,created_at,updated_at&order=created_at.desc&limit=200'],
  ['proposals', 'trade_proposals?select=id,thesis_id,symbol,side,notional,order_type,status,rationale,created_at&order=created_at.desc,id.desc&limit=40'],
  ['fills', 'broker_fills?select=id,trade_intent_id,quantity,price,executed_at&order=executed_at.desc&limit=200'],
  ['insights', 'insights?select=id,title,summary,insight_type,novelty,confidence,status&order=updated_at.desc,id.desc&limit=40'],
  ['predictions', 'predictions?select=id,thesis_id,statement,target_date,probability,status&order=updated_at.desc,id.desc'],
  ['riskControls', 'risk_controls?select=id,control_key,scope,control_type,threshold_json,enforcement_level,status&order=control_key.asc'],
  ['themes', 'ontology_themes?select=id,thesis_id,kind,name,description,status,match_threshold,auto_promote_sources&order=status.asc,name.asc'],
  ['ontologySymbols', 'symbols?select=symbol,status,mention_count,source_count,first_seen_at,last_seen_at&order=source_count.desc,mention_count.desc&limit=300'],
  ['candidates', 'ontology_candidates?select=id,candidate_type,candidate_key,proposed_theme_id,proposed_label,proposed_description,score,evidence_count,source_count,status,last_seen_at,review_note,listed_equity&order=candidate_type.asc,status.asc,score.desc,source_count.desc,id.desc&limit=200'],
  ['actions', 'ontology_management_actions?select=id,actor_id,entity_type,entity_key,action,created_at&order=created_at.desc,id.desc&limit=100'],
];

const PM: Array<[string, string]> = [
  ['markets', 'pm_markets?select=id,venue,slug,question,status,close_time,last_yes,last_no,last_marked_at,thesis_id,rules_summary&order=close_time.asc.nullslast&limit=200'],
  ['positions', 'pm_positions?select=id,market_id,account_key,thesis_id,outcome,status,quantity,average_cost,mark,mark_at,opened_at,closed_at,thesis_text,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200'],
  ['orders', 'pm_orders?select=id,market_id,thesis_id,outcome,side,order_type,size,price,status,mode,venue_order_id,submitted_at,created_at&order=created_at.desc&limit=200'],
  ['fills', 'pm_fills?select=id,order_id,position_id,outcome,side,quantity,price,executed_at&order=executed_at.desc&limit=200'],
  ['notes', 'pm_notes?select=id,market_id,thesis_id,note_type,title,body,created_at&order=created_at.desc&limit=80'],
];

/** Steward scorecard views. Optional: before the outcome migration these serve []. */
const SCORECARD: Array<[string, string]> = [
  ['stewards', 'v_steward_scorecard?select=*&order=sort_order.asc'],
  ['weekly', 'v_steward_scorecard_weekly?select=steward,unit,week_start,iso_week,is_current,trades,priced_trades,wins,hit_rate,realized_pnl&order=week_start.desc,steward.asc&limit=60'],
  ['trend', 'v_steward_trend?select=steward,recent_n,prior_n,recent_expectancy,prior_expectancy,thin,direction'],
  ['theses', 'v_thesis_scorecard?select=thesis_id,name,steward,stated_confidence,results_confidence,outcome_implied_confidence,confidence_gap,priced_trades,wins,miscalibrated,thin,backtest_tests,backtest_trades,backtest_weight,backtest_mean_ret,backtest_effect,calibration_basis,expected_wins,expected_win_rate,calibration_trades,calibration_p&order=priced_trades.desc'],
  ['forecast', 'v_decision_brier_vs_market?select=steward,decision,thesis_id,all_theses,n,brier,market_brier,brier_gap,skill,thin,excluded_no_book&order=steward.asc,decision.asc,all_theses.desc,thesis_id.asc.nullslast'],
  ['gates', 'v_gate_report?select=steward,gate,skips,scored,would_have_won,would_have_won_rate,mean_outcome_pct,verdict,thesis_id,at_stake_pnl,unit,sd_outcome_pct,more_needed&order=steward.asc,scored.desc,skips.desc,gate.asc'],
];

/** Ledger watchdog views (same queries as apps/dashboard/lib/ledger-watchdog.ts). Optional. */
const WATCHDOG: Array<[string, string]> = [
  ['summary', 'v_ledger_watchdog?select=*'],
  ['breaches', 'v_invalidation_breaches?select=steward,lot_table,lot_id,instrument,unit,thesis_id,invalidation_price,mark,mark_at,mark_age_minutes,action_hint,mark_session,first_seen_at,breach_age_minutes,check_count,escalated,escalation,sentence&order=mark_at.desc&limit=50'],
  ['missing', 'v_open_lots_missing_invalidation?select=steward,lot_table,lot_id,instrument,unit,thesis_id,mark,mark_at,opened_at&order=opened_at.asc&limit=50'],
  ['issues', 'v_ledger_integrity?select=check_name,severity,steward,ref_table,ref_id,instrument,detail,at&order=at.desc.nullslast&limit=50'],
];

const MEME: Array<[string, string]> = [
  ['tokens', 'meme_tokens?select=id,venue,mint,symbol,name,status,bonding_curve_status,graduated_at,last_price_sol,last_mcap_sol,last_marked_at,thesis_id,kill_criteria&order=updated_at.desc&limit=200'],
  ['positions', 'meme_positions?select=id,token_id,account_key,thesis_id,status,quantity,average_cost_sol,mark_sol,mark_at,opened_at,closed_at,thesis_text,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200'],
  ['orders', 'meme_orders?select=id,token_id,account_key,thesis_id,side,order_type,size_sol,size_tokens,price_sol,status,mode,venue_order_id,submitted_at,created_at&order=created_at.desc&limit=200'],
  ['fills', 'meme_fills?select=id,order_id,position_id,account_key,side,quantity,price_sol,fee_sol,executed_at&order=executed_at.desc&limit=200'],
  ['notes', 'meme_notes?select=id,token_id,thesis_id,note_type,title,body,created_at&order=created_at.desc&limit=80'],
];

const TEAM: Array<[string, string]> = [
  ['agents', 'desk_agents?select=id,slug,display_name,role_title,charter,accent,avatar_key,status,heartbeat_at,sort_order,meta&order=sort_order.asc,slug.asc'],
  ['domains', 'desk_domains?select=id,slug,name,kind,description,accent,status,sort_order,meta&order=sort_order.asc,slug.asc'],
  ['stewards', 'desk_domain_stewards?select=id,domain_id,agent_id,is_primary,assigned_at,ended_at,note&ended_at=is.null&order=assigned_at.asc,id.asc'],
  ['accounts', 'desk_accounts?select=id,domain_id,account_key,label,currency,status&order=account_key.asc'],
];

function restPath(url: URL): string | null {
  const raw = url.pathname.replace(/\/+$/, '') || '/';
  const marker = '/desk-public-rest';
  const idx = raw.indexOf(marker);
  const suffix = idx >= 0 ? raw.slice(idx + marker.length) : raw;
  if (
    suffix === '/bundle/public' || suffix === 'bundle/public' || raw.endsWith('/bundle/public')
  ) return '/bundle/public';
  if (suffix === '/bundle' || suffix === 'bundle' || raw.endsWith('/bundle')) return '/bundle';
  if (suffix === '/search' || suffix === 'search' || raw.endsWith('/search')) return '/search';
  const path = suffix.startsWith('/rest/v1/') ? suffix : `/rest/v1/${suffix.replace(/^\//, '')}`;
  return path === '/rest/v1' ? null : path;
}

function restHeaders(): HeadersInit {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    Accept: 'application/json',
    Prefer: 'count=none',
  };
}

const restSlots: { active: number; queue: Array<() => void> } = { active: 0, queue: [] };

export function resetDeskRestSlots(): void {
  restSlots.active = 0;
  restSlots.queue = [];
}

function acquireRestSlot(): Promise<void> {
  if (restSlots.active < DESK_REST_CONCURRENCY) {
    restSlots.active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    restSlots.queue.push(() => {
      restSlots.active += 1;
      resolve();
    });
  });
}

function releaseRestSlot(): void {
  restSlots.active -= 1;
  const next = restSlots.queue.shift();
  if (next) next();
}

async function restGetOnce(query: string, optional: boolean): Promise<unknown[]> {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const table = query.split('?')[0];
  if (!table || !ALLOWED_TABLES.has(table)) {
    if (optional) return [];
    throw new Error(`${table || 'unknown'}:not_allowed`);
  }
  await acquireRestSlot();
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/${query}`, {
      headers: restHeaders(),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      const failure = `${table}:${response.status}`;
      if (optional && !CORE_TABLES.has(table)) return [];
      throw new Error(failure);
    }
    const body: unknown = await response.json();
    return Array.isArray(body) ? body : [];
  } finally {
    releaseRestSlot();
  }
}

async function restGet(query: string, optional = false): Promise<unknown[]> {
  const table = query.split('?')[0] ?? '';
  try {
    return await restGetOnce(query, optional);
  } catch (error) {
    if (!CORE_TABLES.has(table)) throw error;
    const message = error instanceof Error ? error.message : 'unknown';
    console.error(JSON.stringify({ event: 'desk_public_rest_core_retry', error: message }));
    try {
      return await restGetOnce(query, optional);
    } catch (retryError) {
      const retryMessage = retryError instanceof Error ? retryError.message : 'unknown';
      console.error(JSON.stringify({
        event: 'desk_public_rest_core_failed',
        error: retryMessage,
      }));
      throw retryError;
    }
  }
}

function queryTable(query: string): string {
  return query.split('?')[0] ?? '';
}

const LESSONS_BEFORE_SEED_QUERY =
  'research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,episode_id,retired_at,created_at&order=created_at.desc,id.desc';
const LESSONS_BEFORE_EPISODE_QUERY =
  'research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,retired_at,created_at&order=created_at.desc,id.desc';
const LESSONS_BEFORE_RETIREMENT_QUERY =
  'research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,created_at&order=created_at.desc,id.desc';
const EPISODE_BELIEFS_QUERY =
  'belief_updates?select=id,thesis_id,domain_id,agent_id,prior_confidence,new_confidence,rationale,observed_at,meta&or=(meta->>lot_table.eq.position_episodes,meta->>episode_id.not.is.null,meta->>position_episode_id.not.is.null)&order=observed_at.desc,id.desc&limit=400';
const CLIP_DISPOSITIONS_QUERY =
  'closed_clip_dispositions?select=episode_id,reason,lesson_id&order=recorded_at.desc';
const OWED_CLOSED_CLIPS_QUERY =
  'v_owed_closed_clip_feedback?select=episode_id,symbol,closed_at,due_at,overdue&order=due_at.asc.nullslast,closed_at.asc,symbol.asc';

/**
 * wait_kind lands with the resolved-test migration. A 400 keeps the five
 * original columns so a killed test is still visible, and not called waiting.
 */
async function loadLessonWaits(): Promise<unknown[]> {
  try {
    return await restGet(LESSON_WAITS_QUERY);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown';
    if (!message.includes(':400')) {
      console.error(JSON.stringify({
        event: 'desk_lesson_waits_failed',
        error: message,
      }));
      return [];
    }
    console.error(JSON.stringify({ event: 'desk_lesson_waits_kind_absent', error: message }));
    return restGet(LESSON_WAITS_QUERY_LEGACY, true);
  }
}

/**
 * The retirement column is new. A 400 means that migration is not applied yet.
 * Keep the previous select so the phone still loads. Any other failure is real.
 */
async function loadResearchLessons(query: string, failures: string[]): Promise<unknown[]> {
  try {
    return await restGet(query);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown';
    if (message.includes(':400')) {
      console.error(JSON.stringify({ event: 'desk_lessons_seed_kept_absent', error: message }));
      try {
        return await restGet(LESSONS_BEFORE_SEED_QUERY);
      } catch (seedError) {
        const seedMessage = seedError instanceof Error ? seedError.message : 'unknown';
        if (!seedMessage.includes(':400')) throw seedError;
        console.error(JSON.stringify({ event: 'desk_lessons_episode_id_absent', error: seedMessage }));
      }
      try {
        return await restGet(LESSONS_BEFORE_EPISODE_QUERY);
      } catch (retry) {
        const retryMessage = retry instanceof Error ? retry.message : 'unknown';
        if (!retryMessage.includes(':400')) throw retry;
        console.error(JSON.stringify({ event: 'desk_lessons_retired_at_absent', error: retryMessage }));
        return restGetNoted(LESSONS_BEFORE_RETIREMENT_QUERY, failures);
      }
    }
    if (CORE_TABLES.has(queryTable(query))) throw error;
    failures.push(message);
    console.error(JSON.stringify({
      event: 'desk_public_rest_section_failed',
      error: message,
    }));
    return [];
  }
}

/**
 * One non-core table may 500/504. That section becomes [] and a note.
 * A core table (the book, its NAV, or the breach views) is never emptied:
 * the bundle fails so the worker can serve the last good snapshot.
 * A second non-core failure still fails the bundle.
 */
async function restGetNoted(query: string, failures: string[]): Promise<unknown[]> {
  try {
    return await restGet(query);
  } catch (error) {
    if (CORE_TABLES.has(queryTable(query))) throw error;
    const message = error instanceof Error ? error.message : 'unknown';
    failures.push(message);
    console.error(JSON.stringify({
      event: 'desk_public_rest_section_failed',
      error: message,
    }));
    return [];
  }
}

/** First failure string per table. Two queries against one table count once. */
function failedTables(failures: readonly string[]): string[] {
  const seen = new Set<string>();
  const notes: string[] = [];
  for (const failure of failures) {
    const table = failure.split(':')[0] || failure;
    if (seen.has(table)) continue;
    seen.add(table);
    notes.push(failure);
  }
  return notes;
}

function refuseManySectionFailures(failures: readonly string[]): void {
  const notes = failedTables(failures);
  if (notes.length > 1) throw new Error(notes.join(','));
}

async function objectFrom(pairs: Array<[string, string]>, optional = true): Promise<Record<string, unknown[]>> {
  const entries = await Promise.all(pairs.map(async ([key, query]) => {
    const soften = optional && !CORE_TABLES.has(queryTable(query));
    return [key, await restGet(query, soften)] as const;
  }));
  return Object.fromEntries(entries);
}

function playbookViewAsBelief(row: unknown): unknown {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
  const record = row as Record<string, unknown>;
  return {
    id: record.id,
    thesis_id: record.thesis_id,
    domain_id: record.domain_id ?? null,
    agent_id: record.agent_id ?? null,
    prior_confidence: record.prior_confidence ?? null,
    new_confidence: record.new_confidence ?? null,
    rationale: record.rationale ?? '',
    observed_at: record.observed_at,
    meta: {
      kind: 'playbook_rule',
      rules: record.rules ?? [],
      steward: record.steward ?? null,
      research_lesson_id: record.research_lesson_id ?? null,
    },
  };
}

/** In-force playbook rules (the view) plus the newest other beliefs. Newest first. */
function beliefRowId(row: unknown): string {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return '';
  const id = (row as Record<string, unknown>).id;
  return typeof id === 'string' ? id : '';
}

async function loadBeliefRows(otherQuery: string, failures: string[]): Promise<unknown[]> {
  const [playbook, other, linked] = await Promise.all([
    restGetNoted(ACTIVE_PLAYBOOK_RULES_QUERY, failures),
    restGetNoted(otherQuery, failures),
    restGet(EPISODE_BELIEFS_QUERY, true),
  ]);
  const shaped = playbook.map(playbookViewAsBelief);
  const seen = new Set<string>();
  const merged: unknown[] = [];
  for (const row of [...linked, ...shaped, ...other]) {
    const id = beliefRowId(row);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    merged.push(row);
  }
  return merged.sort((a, b) => {
    const left = a && typeof a === 'object' && !Array.isArray(a) ? a as Record<string, unknown> : {};
    const right = b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : {};
    const at = String(right.observed_at ?? '').localeCompare(String(left.observed_at ?? ''));
    if (at !== 0) return at;
    return String(left.id ?? '').localeCompare(String(right.id ?? ''));
  });
}

function asRows(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function clipText(value: unknown, max: number): unknown {
  if (typeof value !== 'string' || value.length <= max) return value;
  return value.slice(0, max);
}

function clipRows(rows: unknown[], field: string, max: number): unknown[] {
  return rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
    const record = row as Record<string, unknown>;
    const next = clipText(record[field], max);
    if (next === record[field]) return row;
    return { ...record, [field]: next };
  });
}

/** Open (not filled/canceled/rejected/expired) plus rows newer than `since`. */
function openOrRecent(timeColumn: string, since: string): string {
  const live = [
    'status.neq.filled',
    'status.neq.canceled',
    'status.neq.cancelled',
    'status.neq.rejected',
    'status.neq.expired',
  ].join(',');
  return `or=(and(${live}),${timeColumn}.gte.${since})`;
}

function publicCandidateQuery(): string {
  return `ontology_candidates?select=id,candidate_type,candidate_key,proposed_theme_id,proposed_label,proposed_description,score,evidence_count,source_count,status,last_seen_at,review_note,listed_equity&status=eq.pending&order=candidate_type.asc,score.desc,source_count.desc,id.desc&limit=${PUBLIC_CANDIDATE_FETCH}`;
}

function publicPm(since: string): Array<[string, string]> {
  const orders = openOrRecent('created_at', since);
  return [
    ['markets', 'pm_markets?select=id,venue,slug,question,status,close_time,last_yes,last_no,last_marked_at,thesis_id&order=close_time.asc.nullslast&limit=200'],
    ['positions', 'pm_positions?select=id,market_id,account_key,thesis_id,outcome,status,quantity,average_cost,mark,mark_at,opened_at,closed_at,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200'],
    ['orders', `pm_orders?select=id,market_id,thesis_id,outcome,side,order_type,size,price,status,mode,venue_order_id,submitted_at,created_at&${orders}&order=created_at.desc&limit=${PUBLIC_ORDER_LIMIT}`],
    ['fills', `pm_fills?select=id,order_id,position_id,outcome,side,quantity,price,executed_at&order=executed_at.desc&limit=${PUBLIC_FILL_LIMIT}`],
    ['notes', `pm_notes?select=id,market_id,thesis_id,note_type,title,body,created_at&order=created_at.desc&limit=${PUBLIC_NOTE_LIMIT}`],
  ];
}

function publicMeme(since: string): Array<[string, string]> {
  const orders = openOrRecent('created_at', since);
  return [
    ['tokens', 'meme_tokens?select=id,venue,mint,symbol,name,status,bonding_curve_status,graduated_at,last_price_sol,last_mcap_sol,last_marked_at,thesis_id&order=updated_at.desc&limit=200'],
    ['positions', 'meme_positions?select=id,token_id,account_key,thesis_id,status,quantity,average_cost_sol,mark_sol,mark_at,opened_at,closed_at,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200'],
    ['orders', `meme_orders?select=id,token_id,account_key,thesis_id,side,order_type,size_sol,size_tokens,price_sol,status,mode,venue_order_id,submitted_at,created_at&${orders}&order=created_at.desc&limit=${PUBLIC_ORDER_LIMIT}`],
    ['fills', `meme_fills?select=id,order_id,position_id,account_key,side,quantity,price_sol,fee_sol,executed_at&order=executed_at.desc&limit=${PUBLIC_FILL_LIMIT}`],
    ['notes', `meme_notes?select=id,token_id,thesis_id,note_type,title,body,created_at&order=created_at.desc&limit=${PUBLIC_NOTE_LIMIT}`],
  ];
}

/**
 * Recent pnl tail plus the ledger's earliest mark when the tail is full.
 * The start row is `pnl_start`, not another point on the liveline.
 * Account snapshots still skip the inception read when their own window is short.
 */
async function pnlWindow(
  table: 'pm_pnl' | 'meme_pnl',
  cols: string,
  limit: number,
  failures: string[],
): Promise<{ pnl: unknown[]; pnl_start: unknown | null }> {
  const [latest, first] = await Promise.all([
    restGetNoted(`${table}?select=${cols}&order=as_of.desc,id.desc&limit=${limit}`, failures),
    restGetNoted(`${table}?select=${cols}&order=as_of.asc,id.asc&limit=1`, failures),
  ]);
  return attachPnlStart(latest, first[0] ?? null, limit);
}

async function publicAccountWindow(failures: string[]): Promise<{ accountLatest: unknown[]; accountFirst: unknown[] }> {
  const latest = await restGetNoted(
    `account_snapshots?select=${ACCOUNT_COLS}&${AGENTIC_FILTER}&order=observed_at.desc,id.desc&limit=${PUBLIC_ACCOUNT_LIMIT}`,
    failures,
  );
  if (latest.length < PUBLIC_ACCOUNT_LIMIT) {
    const oldest = latest.length ? latest[latest.length - 1] : null;
    return { accountLatest: latest, accountFirst: oldest ? [oldest] : [] };
  }
  const first = await restGetNoted(
    `account_snapshots?select=${ACCOUNT_COLS}&${AGENTIC_FILTER}&order=observed_at.asc,id.asc&limit=1`,
    failures,
  );
  return { accountLatest: latest, accountFirst: first };
}

function proveRows(
  rows: unknown[] | null,
  source: string,
  asOf: string | null,
  missingReason: string | null,
): { value: unknown[] | null; source: string; as_of: string | null; missing_reason: string | null } {
  if (rows === null) {
    return { value: null, source, as_of: null, missing_reason: missingReason ?? 'not_stored' };
  }
  return { value: rows, source, as_of: rows.length ? asOf : null, missing_reason: null };
}

function firstText(rows: unknown[] | null, key: string): string | null {
  const row = rows?.[0];
  if (!row || typeof row !== 'object') return null;
  const value = (row as Record<string, unknown>)[key];
  return typeof value === 'string' && value ? value : null;
}

/** A missing orrery table is not_stored. It does not fail the book, and it is not a zero. */
async function restGetOrrery(query: string): Promise<{ rows: unknown[] | null; missingReason: string | null }> {
  const table = query.split('?')[0] ?? '';
  if (!ALLOWED_TABLES.has(table)) return { rows: null, missingReason: 'not_stored' };
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  await acquireRestSlot();
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/${query}`, {
      headers: restHeaders(),
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 404) return { rows: null, missingReason: 'not_stored' };
    if (!response.ok) {
      console.error(JSON.stringify({ event: 'desk_orrery_read_failed', table, status: response.status }));
      return { rows: null, missingReason: 'read_failed' };
    }
    const body: unknown = await response.json();
    return { rows: Array.isArray(body) ? body : [], missingReason: null };
  } catch (error) {
    console.error(JSON.stringify({
      event: 'desk_orrery_read_failed',
      table,
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return { rows: null, missingReason: 'read_failed' };
  } finally {
    releaseRestSlot();
  }
}

async function buildOrrery(): Promise<Record<string, unknown>> {
  const [lotMarks, riskState, riskLog, bookDaily, narration, timeline, letters, paperRules, sessionMarks] = await Promise.all([
    restGetOrrery(ORRERY_QUERIES.lotMarks),
    restGetOrrery(ORRERY_QUERIES.riskState),
    restGetOrrery(ORRERY_QUERIES.riskLog),
    restGetOrrery(ORRERY_QUERIES.bookDaily),
    restGetOrrery(ORRERY_QUERIES.narration),
    restGetOrrery(ORRERY_QUERIES.timeline),
    restGetOrrery(ORRERY_QUERIES.letters),
    restGetOrrery(ORRERY_QUERIES.paperRules),
    restGetOrrery(ORRERY_QUERIES.sessionMarks),
  ]);
  return {
    lot_marks: proveRows(lotMarks.rows, 'lot_daily_marks', firstText(lotMarks.rows, 'session_date'), lotMarks.missingReason),
    risk_state: proveRows(riskState.rows, 'lot_risk_state', firstText(riskState.rows, 'changed_at'), riskState.missingReason),
    risk_log: proveRows(riskLog.rows, 'lot_risk_state_log', firstText(riskLog.rows, 'session_date'), riskLog.missingReason),
    book_daily: proveRows(bookDaily.rows, 'book_daily_state', firstText(bookDaily.rows, 'as_of'), bookDaily.missingReason),
    narration: proveRows(narration.rows, 'agent_narration', firstText(narration.rows, 'ts'), narration.missingReason),
    timeline: proveRows(timeline.rows, 'v_decision_timeline', firstText(timeline.rows, 'at'), timeline.missingReason),
    letters: proveRows(letters.rows, 'daily_letter', firstText(letters.rows, 'published_at'), letters.missingReason),
    paper_rules: proveRows(paperRules.rows, 'paper_rule_daily', firstText(paperRules.rows, 'session_date'), paperRules.missingReason),
    session_marks: proveRows(sessionMarks.rows, 'decision_session_marks', firstText(sessionMarks.rows, 'observed_at'), sessionMarks.missingReason),
  };
}

async function buildBundle(mode: 'full' | 'public'): Promise<Record<string, unknown>> {
    const failures: string[] = [];
    const since = mode === 'public' ? new Date(Date.now() - PUBLIC_RECENT_MS).toISOString() : '';
    const tables = (mode === 'public'
      ? REQUIRED.filter(([key]) =>
        PUBLIC_KEYS.has(key)
        && key !== 'accountLatest'
        && key !== 'accountFirst'
        && key !== 'cycles'
        && key !== 'scenarios'
        && key !== 'artifacts')
      : REQUIRED
    ).filter(([key]) => key !== 'beliefs').map(([key, query]) => {
      if (mode !== 'public') return [key, query] as const;
      if (key === 'candidates') return [key, publicCandidateQuery()] as const;
      if (key === 'tests') return [key, PUBLIC_TEST_QUERY] as const;
      if (key === 'intents') {
        return [key, `trade_intents?select=id,account_key,symbol,side,status,mode,notional,quantity,order_type,broker_order_id,created_at,updated_at&${openOrRecent('created_at', since)}&order=created_at.desc&limit=${PUBLIC_ORDER_LIMIT}`] as const;
      }
      if (key === 'fills') {
        return [key, `broker_fills?select=id,trade_intent_id,quantity,price,executed_at&order=executed_at.desc&limit=${PUBLIC_FILL_LIMIT}`] as const;
      }
      return [key, query] as const;
    });
    const pnlLimit = mode === 'public' ? PUBLIC_PNL_LIMIT : PNL_TAIL_LIMIT;
    const pmPnlCols = mode === 'public' ? PM_PNL_PUBLIC_COLS : PM_PNL_COLS;
    const memePnlCols = mode === 'public' ? MEME_PNL_PUBLIC_COLS : MEME_PNL_COLS;
    const [required, beliefRows, pmRaw, memeRaw, team, accounts, pmPnl, memePnl, scorecard, watchdog, summaries, earnings, lessonWaits, shadows, clipDispositions, owedClosedClips, benchmarks, paperSignals] = await Promise.all([
      Promise.all(tables.map(async ([key, query]) => [
        key,
        key === 'lessons'
          ? await loadResearchLessons(query, failures)
          : await restGetNoted(query, failures),
      ] as const)),
      loadBeliefRows(OTHER_BELIEFS_QUERY, failures),
      objectFrom(mode === 'public' ? publicPm(since) : PM),
      objectFrom(mode === 'public' ? publicMeme(since) : MEME),
      objectFrom(TEAM),
      mode === 'public' ? publicAccountWindow(failures) : Promise.resolve(null),
      pnlWindow('pm_pnl', pmPnlCols, pnlLimit, failures),
      pnlWindow('meme_pnl', memePnlCols, pnlLimit, failures),
      objectFrom(SCORECARD),
      objectFrom(WATCHDOG),
      mode === 'public' ? restGetNoted(PUBLIC_SUMMARY_QUERY, failures) : Promise.resolve([]),
      restGet(EARNINGS_QUERY, true),
      loadLessonWaits(),
      restGet(SHADOWS_QUERY, true),
      restGet(CLIP_DISPOSITIONS_QUERY, true),
      restGet(OWED_CLOSED_CLIPS_QUERY, true),
      restGet('benchmark_closes?select=symbol,session_date,close&symbol=eq.SPY&order=session_date.desc&limit=1000', true),
      restGet('quantanamo_paper_signals?select=session_date,rule_id,symbol,action,paper_price&order=session_date.asc&limit=500', true),
    ]);
    const orrery = await buildOrrery();
    refuseManySectionFailures(failures);
    const body: Record<string, unknown> = Object.fromEntries(required);
    body.beliefs = beliefRows;
    let pm: Record<string, unknown> = { ...pmRaw, pnl: pmPnl.pnl, pnl_start: pmPnl.pnl_start };
    let meme: Record<string, unknown> = { ...memeRaw, pnl: memePnl.pnl, pnl_start: memePnl.pnl_start };
    if (accounts) {
      body.accountLatest = accounts.accountLatest;
      body.accountFirst = accounts.accountFirst;
      body.beliefs = clipRows(asRows(body.beliefs), 'rationale', PUBLIC_TEXT);
      body.lessons = clipRows(asRows(body.lessons), 'summary', PUBLIC_TEXT);
      body.runs = clipRows(asRows(body.runs), 'notes', PUBLIC_TEXT);
      const rawTests = asRows(body.tests);
      const projected = projectPublicTests(rawTests, summaries);
      body.tests = projected;
      const testIds = projected.map((row) => Number(row.id)).filter((id) => Number.isFinite(id));
      const cycleIds = [...new Set(projected.map((row) => Number(row.cycle_id)).filter((id) => Number.isFinite(id) && id > 0))];
      const [cycles, scenarios] = await Promise.all([
        cycleIds.length
          ? restGetNoted(`research_cycles?select=id,external_key,thesis_id,hypothesis,preregistered_outcome,preregistered_at,stage,status,iteration,market_regime&id=in.(${cycleIds.join(',')})`, failures)
          : Promise.resolve([]),
        testIds.length
          ? restGetNoted(`test_scenarios?select=id,test_id,scenario_key,market_regime,cost_multiplier,outcome,metric_value,breach_type&test_id=in.(${testIds.join(',')})`, failures)
          : Promise.resolve([]),
      ]);
      refuseManySectionFailures(failures);
      body.cycles = cycles.map((row) => {
        const record = row && typeof row === 'object' && !Array.isArray(row) ? row as Record<string, unknown> : null;
        if (!record) return row;
        return {
          ...record,
          hypothesis: clipPublicNote(record.hypothesis, PUBLIC_NOTE_CHARS) ?? '',
          preregistered_outcome: clipPublicNote(record.preregistered_outcome, PUBLIC_NOTE_CHARS) ?? '',
        };
      });
      body.scenarios = scenarios;
      body.artifacts = slimPublicArtifacts(summaries, rawTests);
      pm = { ...pm, notes: clipRows(asRows(pm.notes), 'body', PUBLIC_NOTE_BODY) };
      meme = { ...meme, notes: clipRows(asRows(meme.notes), 'body', PUBLIC_NOTE_BODY) };
    }
    const notes = failedTables(failures);
    refuseManySectionFailures(failures);
    return {
      ...body,
      earnings,
      benchmarks,
      paperSignals,
      orrery,
      lesson_waits: lessonWaits,
      shadows,
      clipDispositions,
      owedClosedClips,
      pm,
      meme,
      team,
      scorecard,
      watchdog,
      ...(notes.length === 1 ? { read_notes: notes } : {}),
    };
}

async function refreshBundle(mode: 'full' | 'public', slot: BundleSlot): Promise<void> {
  try {
    console.error(JSON.stringify({ event: 'desk_public_bundle_refresh', slot }));
    const generatedAt = new Date().toISOString();
    const body = await buildBundle(mode);
    body.generated_at = generatedAt;
    const saved = await saveDeskBundle(slot, generatedAt, body);
    if (!saved) throw new Error('desk_public_bundle_save_failed');
  } catch (error) {
    console.error(JSON.stringify({
      event: 'desk_public_bundle_refresh_failed',
      slot,
      error: error instanceof Error ? error.message : 'unknown',
    }));
    await markDeskRefreshFailed(slot);
  }
}

export type BundleServeOptions = {
  /**
   * /api/health only. When the stored book is older than the fresh window,
   * wait at most this long for the single-flight refresh, then answer with
   * whatever row we have. /api/desk omits it and returns immediately.
   */
  waitForRefreshMs?: number;
};

function healthMeta(
  waitMs: number,
  refreshing: boolean,
  ledger: LedgerFreshness | null,
): { refreshing: boolean; ledger: LedgerFreshness | null } | undefined {
  if (waitMs <= 0) return undefined;
  return { refreshing, ledger };
}

/**
 * Serve the last good bundle. A fresh row returns immediately. An older row
 * returns immediately and one refresh runs in the background, unless this is
 * a health read: that one waits up to 3s for the same single-flight refresh.
 * A failed refresh keeps that row and sets X-Desk-Stale. Nothing here
 * substitutes an empty book for a core-table miss.
 */
export async function handleBundle(
  mode: 'full' | 'public',
  options?: BundleServeOptions,
): Promise<Response> {
  const slot: BundleSlot = mode;
  const waitMs = options?.waitForRefreshMs ?? 0;
  let ledger: LedgerFreshness | null = null;
  try {
    const [stored, freshness] = await Promise.all([
      readDeskBundle(slot),
      waitMs > 0 ? readLedgerFreshness() : Promise.resolve(null),
    ]);
    ledger = freshness;
    if (stored?.fresh) return bundleResponse(stored.payload, false, healthMeta(waitMs, false, ledger));
    const claim = await claimDeskRefresh(slot);
    if (stored) {
      const refreshing = claim === 'claimed' || claim === 'busy';
      if (claim === 'claimed') scheduleBundleRefresh(refreshBundle(mode, slot));
      if (waitMs > 0 && refreshing) {
        const updated = await pollNewerBundle(slot, stored.generatedAt, waitMs);
        if (updated) return bundleResponse(updated.payload, updated.refreshFailed, healthMeta(waitMs, false, ledger));
        console.error(JSON.stringify({
          event: 'desk_public_bundle_health_stale',
          slot,
          generated_at: stored.generatedAt,
          refreshing: true,
        }));
      }
      return bundleResponse(stored.payload, stored.refreshFailed, healthMeta(waitMs, refreshing, ledger));
    }
    if (claim === 'busy') {
      const waited = await waitForDeskBundle(slot);
      if (waited) return bundleResponse(waited.payload, waited.refreshFailed, healthMeta(waitMs, false, ledger));
      // The other refresh still holds the lock. A second fan-out would hit
      // the same 8s statement timeout. The next request reads whatever it stored.
      return Response.json({ error: 'Desk ledger unavailable' }, { status: 503 });
    }
    const generatedAt = new Date().toISOString();
    const body = await buildBundle(mode);
    body.generated_at = generatedAt;
    await saveDeskBundle(slot, generatedAt, body);
    return bundleResponse(body, false, healthMeta(waitMs, false, ledger));
  } catch (error) {
    console.error(JSON.stringify({
      event: 'desk_public_rest_bundle_failed',
      mode,
      error: error instanceof Error ? error.message : 'unknown',
    }));
    await markDeskRefreshFailed(slot);
    const stored = await readDeskBundle(slot);
    if (stored) return bundleResponse(stored.payload, true, healthMeta(waitMs, false, ledger));
    return Response.json({ error: 'Desk ledger unavailable' }, { status: 503 });
  }
}

async function handleSearch(url: URL): Promise<Response> {
  const q = (url.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return Response.json({ results: [], source: 'agent_narration,daily_letter', missing_reason: null });
  }
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceKey) {
    return Response.json({ results: null, missing_reason: 'not_stored' }, { status: 503 });
  }
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/desk_text_search`, {
    method: 'POST',
    headers: { ...restHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p: { q, limit: 20 } }),
  });
  if (response.status === 404) {
    return Response.json({ results: null, source: 'agent_narration,daily_letter', missing_reason: 'not_stored' });
  }
  if (!response.ok) {
    console.error(JSON.stringify({ event: 'desk_text_search_failed', status: response.status }));
    return Response.json({ results: null, source: 'agent_narration,daily_letter', missing_reason: 'read_failed' });
  }
  const body: unknown = await response.json();
  return Response.json({
    results: Array.isArray(body) ? body : [],
    source: 'agent_narration,daily_letter',
    missing_reason: null,
  });
}

async function onRequest(req: Request): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }
  const url = new URL(req.url);
  const path = restPath(url);
  const waitMs = req.headers.get(DESK_HEALTH_WAIT_HEADER) === '1' ? HEALTH_REFRESH_WAIT_MS : 0;
  if (path === '/bundle/public') return handleBundle('public', { waitForRefreshMs: waitMs });
  if (path === '/bundle') return handleBundle('full', { waitForRefreshMs: waitMs });
  if (path === '/search') return handleSearch(url);
  if (!path) return Response.json({ error: 'Not found' }, { status: 404 });
  const match = TABLE_RE.exec(path);
  const table = match?.[1];
  if (!table || !ALLOWED_TABLES.has(table)) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceKey) {
    return Response.json({ error: 'Desk ledger unavailable' }, { status: 503 });
  }

  const upstream = `${supabaseUrl}${path}${url.search}`;
  const response = await fetch(upstream, { method: 'GET', headers: restHeaders() });
  const body = await response.arrayBuffer();
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const contentType = response.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  return new Response(body, { status: response.status, headers });
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve(onRequest);
}
