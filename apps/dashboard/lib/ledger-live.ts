import { mapBacktestArtifacts } from './backtest-artifacts';
import type { OrreryBundle } from '@quantanamo/contracts/orrery';
import { mapBenchmarkCloses } from './desk-curve';
import { listClosedClipFeedback, mapClipDispositions, mapOwedClosedClips } from './closed-clip-feedback';
import {
  slimPublicTests,
  strategyTestCounts,
  withMeasuredTests,
} from './strategy-tests-public';
import * as z from 'zod';

import {
  mapAccount,
  mapAccounts,
  mapAgentRuns,
  mapAutomations,
  mapCandidates,
  mapCatalysts,
  mapCloudRuns,
  mapCloudTasks,
  mapCycles,
  mapEarnings,
  mapEvidence,
  mapExposures,
  mapFills,
  mapInsights,
  mapIntents,
  mapLessons,
  mapOntologyActions,
  mapOntologySymbols,
  mapPositions,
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
  mapTheses,
  mapThesisSymbolLinks,
  type JsonObjectRow,
} from './ledger-map';
import { assembleTeam, emptyTeam } from './desk-team';
import {
  emptyStewardScorecard,
  mapStewardScorecard,
  type StewardScorecardPayload,
} from './steward-scorecard';
import {
  emptyLedgerWatchdog,
  mapLedgerWatchdog,
  WATCHDOG_QUERIES,
  type LedgerWatchdog,
} from './ledger-watchdog';
import { mapLessonWaits } from './lesson-waits';
import { mapShadowCandidates } from './shadow-tally';
import type { DeskPayload, DeskTeamPayload } from './ledger-types';
import {
  emptyMemeCoins,
  hydrateMemeDesk,
  mapMemeCoins,
  openMemeCount,
  type MemeCoinsPayload,
} from './meme-book';
import { AGENTIC_LAST4, assembleBookPerformance, latestBookExposures, snapshotForBook } from './book-performance';
import {
  emptyPredictionMarkets,
  hydratePredictionDesk,
  mapPredictionMarkets,
  openPredictionCount,
  type PredictionMarketsPayload,
} from './prediction-book';
import { assembleRoutines } from './routines';
import { ACTIVE_PLAYBOOK_RULES_QUERY, mapBeliefs, mergeBeliefSources } from './beliefs';
import { assembleFillLog, attachThesisLots } from './thesis-book';
import { attachPnlStart, PNL_TAIL_LIMIT } from './pnl-inception';

const JsonArraySchema = z.array(z.object({}).passthrough());
export const REST_FETCH_MS = 8_000;

/** PostgREST credentials for a SELECT-only desk load. Never a service_role JWT. */
export type DeskRestAuth = {
  supabaseUrl: string;
  apiKey: string;
  accessToken: string;
  fetchMs?: number;
};

async function restRows(path: string, auth: DeskRestAuth) {
  const response = await fetch(`${auth.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, {
    headers: {
      apikey: auth.apiKey,
      Authorization: `Bearer ${auth.accessToken}`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(auth.fetchMs ?? REST_FETCH_MS),
  });
  if (!response.ok) {
    throw new Error(`Supabase REST ${path} failed: ${response.status}`);
  }
  return JsonArraySchema.parse(await response.json());
}

const BELIEF_COLUMNS = 'id,thesis_id,domain_id,agent_id,prior_confidence,new_confidence,rationale,observed_at,meta';
const BELIEF_UPDATES_LIMITED =
  `belief_updates?select=${BELIEF_COLUMNS}&order=observed_at.desc,id.desc&limit=80`;
const BELIEF_UPDATES_OTHER =
  `belief_updates?select=${BELIEF_COLUMNS}&or=(meta->>kind.is.null,meta->>kind.neq.playbook_rule)&order=observed_at.desc,id.desc&limit=80`;
const EPISODE_BELIEFS_QUERY =
  `belief_updates?select=${BELIEF_COLUMNS}&or=(meta->>lot_table.eq.position_episodes,meta->>episode_id.not.is.null,meta->>position_episode_id.not.is.null)&order=observed_at.desc,id.desc&limit=400`;
const CLIP_DISPOSITIONS_QUERY =
  'closed_clip_dispositions?select=episode_id,reason,lesson_id&order=recorded_at.desc';
/** Same rows as private.owed_closed_clip_feedback. Optional until that view is applied. */
export const OWED_CLOSED_CLIPS_QUERY =
  'v_owed_closed_clip_feedback?select=episode_id,symbol,closed_at,due_at,overdue&order=due_at.asc.nullslast,closed_at.asc,symbol.asc';

/**
 * Every in-force playbook rule, plus the newest other beliefs for the trail.
 * If the view is not applied yet, keep the previous capped belief_updates read.
 */
function mergeRowsById(rows: readonly JsonObjectRow[]): JsonObjectRow[] {
  const seen = new Set<string>();
  const out: JsonObjectRow[] = [];
  for (const row of rows) {
    const id = typeof row.id === 'string' ? row.id : '';
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    out.push(row);
  }
  return out;
}

async function loadBeliefRows(auth: DeskRestAuth): Promise<JsonObjectRow[]> {
  const [limited, playbook, other, linked] = await Promise.all([
    restOptional(BELIEF_UPDATES_LIMITED, auth),
    restOptional(ACTIVE_PLAYBOOK_RULES_QUERY, auth),
    restOptional(BELIEF_UPDATES_OTHER, auth),
    restOptional(EPISODE_BELIEFS_QUERY, auth),
  ]);
  const base = playbook.length ? mergeBeliefSources(other, playbook) : limited;
  return mergeRowsById([...linked, ...base]);
}

const LESSONS_ORDER = 'order=created_at.desc,id.desc';
const LESSONS_QUERY =
  `research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,episode_id,retired_at,seed_kept_at,created_at&${LESSONS_ORDER}`;
const LESSONS_QUERY_BEFORE_SEED =
  `research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,episode_id,retired_at,created_at&${LESSONS_ORDER}`;
const LESSONS_QUERY_BEFORE_EPISODE =
  `research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,retired_at,created_at&${LESSONS_ORDER}`;
const LESSONS_QUERY_BEFORE_RETIREMENT =
  `research_lessons?select=id,cycle_id,test_id,thesis_id,lesson_type,summary,market_regime,incorporated,created_at&${LESSONS_ORDER}`;

/**
 * Prefer the retirement column. Before that migration the column is absent
 * and PostgREST answers 400; keep the previous select so the book still loads.
 */
async function loadResearchLessons(auth: DeskRestAuth): Promise<JsonObjectRow[]> {
  try {
    return await restRows(LESSONS_QUERY, auth);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!message.includes('failed: 400')) throw error;
    console.error(JSON.stringify({
      event: 'ledger_lessons_seed_kept_absent',
      error: message,
    }));
    try {
      return await restRows(LESSONS_QUERY_BEFORE_SEED, auth);
    } catch (seedError) {
      const seedMessage = seedError instanceof Error ? seedError.message : '';
      if (!seedMessage.includes('failed: 400')) throw seedError;
      console.error(JSON.stringify({
        event: 'ledger_lessons_episode_id_absent',
        error: seedMessage,
      }));
    }
    try {
      return await restRows(LESSONS_QUERY_BEFORE_EPISODE, auth);
    } catch (retry) {
      const retryMessage = retry instanceof Error ? retry.message : '';
      if (!retryMessage.includes('failed: 400')) throw retry;
      console.error(JSON.stringify({
        event: 'ledger_lessons_retired_at_absent',
        error: retryMessage,
      }));
      return restRows(LESSONS_QUERY_BEFORE_RETIREMENT, auth);
    }
  }
}

/**
 * wait_kind lands with the resolved-test migration. A 400 means that column
 * is not there yet. The five original columns still split killed from queued.
 */
async function loadLessonWaitsRest(auth: DeskRestAuth): Promise<JsonObjectRow[]> {
  try {
    return await restRows(LESSON_WAITS_QUERY, auth);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!message.includes('failed: 400')) {
      console.error(JSON.stringify({
        event: 'ledger_rest_skipped',
        path: LESSON_WAITS_QUERY,
        error: message || 'unknown',
      }));
      return [];
    }
    console.error(JSON.stringify({
      event: 'ledger_lesson_waits_kind_absent',
      error: message,
    }));
    return restOptional(LESSON_WAITS_QUERY_LEGACY, auth);
  }
}

async function restOptional(path: string, auth: DeskRestAuth): Promise<JsonObjectRow[]> {
  try {
    return await restRows(path, auth);
  } catch (error) {
    console.error(JSON.stringify({
      event: 'ledger_rest_skipped',
      path,
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return [];
  }
}

export async function loadDeskFromRest(auth: DeskRestAuth): Promise<DeskPayload> {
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
  ] = await Promise.all([
    restRows('theses?select=id,name,summary,status,confidence,stated_confidence,results_confidence,time_horizon,stance,variant_perception,falsifier,created_at,updated_at&order=confidence.desc,name.asc', auth),
    restRows('thesis_symbols?select=thesis_id,symbol,role&order=weight_hint.desc,symbol.asc', auth),
    loadBeliefRows(auth),
    restRows('thesis_evidence?select=id,thesis_id,evidence_type,direction,summary,source_url,confidence,created_at&order=created_at.desc,id.desc&limit=200', auth),
    restRows('thesis_scores?select=id,thesis_id,scored_at,confidence,momentum,evidence_quality,catalyst_strength,portfolio_fit,risk,notes&order=scored_at.desc,id.desc&limit=400', auth),
    restRows('thesis_relations?select=src_thesis_id,dst_thesis_id,relation_type,strength,rationale', auth),
    restRows('runs?select=id,run_type,started_at,completed_at,notes&order=started_at.desc,id.desc&limit=80', auth),
    restRows('cloud_runs?select=id,trigger_key,trigger_source,market_slot,mode,status,scheduled_for,started_at,completed_at,error_text,summary&order=created_at.desc&limit=40', auth),
    restRows('cloud_tasks?select=id,run_id,task_type,entity_type,entity_key,status,attempt_count,error_text,queued_at,started_at,completed_at&order=queued_at.desc&limit=60', auth),
    restRows('codex_automations?select=id,name,status,rrule,model,next_run_at,last_run_at&order=status.asc,name.asc', auth),
    restRows('catalysts?select=id,thesis_id,symbol,catalyst_type,event_date,summary,source,status,created_at&order=event_date.asc,created_at.desc', auth),
    restRows('research_queue?select=id,priority,status,topic,reason,source,created_at,updated_at&order=priority.desc,created_at.desc', auth),
    loadResearchLessons(auth),
    restRows('postmortems?select=id,trade_proposal_id,thesis_id,created_at,outcome,lesson&order=created_at.desc,id.desc&limit=40', auth),
    restRows('research_cycles?select=id,external_key,thesis_id,hypothesis,preregistered_outcome,preregistered_at,stage,status,iteration,market_regime&order=updated_at.desc,id.desc', auth),
    restRows('strategy_tests?select=id,external_key,cycle_id,variant_label,status,total_return,max_drawdown,deflated_sharpe,cost_multiplier,stress_regime,failure_reason,autopsy,tested_at,price_source,window_start,window_end,symbols,params_json&order=tested_at.desc,id.desc', auth),
    restRows('backtest_artifacts?select=id,test_id,thesis_id,artifact_kind,title,mime_type,payload_json,storage_bucket,storage_path,source,created_at&order=created_at.desc,id.desc', auth),
    restRows('test_scenarios?select=id,test_id,scenario_key,market_regime,cost_multiplier,outcome,metric_value,breach_type&order=tested_at.desc,id.desc', auth),
    restRows('agent_runs?select=id,cycle_id,agent_role,independence_group,price_blinded,status,summary,created_at&order=created_at.desc,id.desc', auth),
    restRows('account_snapshots?select=observed_at,account_label,total_value,equity_value,cash,buying_power,source&account_label=ilike.*Agentic*&order=observed_at.desc,id.desc&limit=200', auth),
    restRows('account_snapshots?select=observed_at,account_label,total_value,equity_value,cash,buying_power,source&account_label=ilike.*Agentic*&order=observed_at.asc,id.asc&limit=1', auth),
    restRows('position_episodes?select=id,account_key,symbol,status,quantity,average_cost,opened_at,closed_at,next_review_at,thesis_id,invalidation_price,invalidation_note,untagged:meta->>untagged&status=in.(proposed,open,closing,closed)&order=opened_at.desc.nullslast,symbol.asc&limit=400', auth),
    restRows(`portfolio_exposure?select=symbol,quantity,average_buy_price,last_price,observed_at,account_last4&account_last4=eq.${AGENTIC_LAST4}&order=observed_at.desc,quantity.desc&limit=80`, auth),
    restRows('trade_intents?select=id,account_key,symbol,side,status,mode,notional,quantity,order_type,broker_order_id,created_at,updated_at&order=created_at.desc&limit=200', auth),
    restRows('trade_proposals?select=id,thesis_id,symbol,side,notional,order_type,status,rationale,created_at&order=created_at.desc,id.desc&limit=40', auth),
    restRows('broker_fills?select=id,trade_intent_id,quantity,price,executed_at&order=executed_at.desc&limit=200', auth),
    restRows('insights?select=id,title,summary,insight_type,novelty,confidence,status&order=updated_at.desc,id.desc&limit=40', auth),
    restRows('predictions?select=id,thesis_id,statement,target_date,probability,status&order=updated_at.desc,id.desc', auth),
    restRows('risk_controls?select=id,control_key,scope,control_type,threshold_json,enforcement_level,status&order=control_key.asc', auth),
    restRows('ontology_themes?select=id,thesis_id,kind,name,description,status,match_threshold,auto_promote_sources&order=status.asc,name.asc', auth),
    restRows('symbols?select=symbol,status,mention_count,source_count,first_seen_at,last_seen_at&order=source_count.desc,mention_count.desc&limit=300', auth),
    restRows('ontology_candidates?select=id,candidate_type,candidate_key,proposed_theme_id,proposed_label,proposed_description,score,evidence_count,source_count,status,last_seen_at,review_note,listed_equity&order=candidate_type.asc,status.asc,score.desc,source_count.desc,id.desc&limit=200', auth),
    restRows('ontology_management_actions?select=id,actor_id,entity_type,entity_key,action,created_at&order=created_at.desc,id.desc&limit=100', auth),
  ]);

  const [prediction, meme, team, scorecard, watchdog, earnings, lessonWaits, shadows, clipDispositions, owedClosedClips, benchmarks, paperSignals] = await Promise.all([
    loadPredictionMarketsRest(auth),
    loadMemeCoinsRest(auth),
    loadTeamRest(auth),
    loadScorecardRest(auth),
    loadWatchdogRest(auth),
    restOptional(EARNINGS_QUERY, auth),
    loadLessonWaitsRest(auth),
    restOptional(SHADOWS_QUERY, auth),
    restOptional(CLIP_DISPOSITIONS_QUERY, auth),
    restOptional(OWED_CLOSED_CLIPS_QUERY, auth),
    restOptional(BENCHMARK_QUERY, auth),
    restOptional(PAPER_SIGNALS_QUERY, auth),
  ]);
  return assembleDeskFromRestBag({
    theses, symbols, beliefs, evidence, scores, relations, runs, cloudRuns, cloudTasks,
    automations, catalysts, queue, lessons, postmortems, cycles, tests, artifacts,
    scenarios, agentRuns, accountLatest, accountFirst, positions, exposures,
    intents, proposals, fills, insights, predictions, riskControls, themes,
    ontologySymbols, candidates, actions, prediction, meme, team, scorecard, watchdog, earnings,     lessonWaits, shadows,
    clipDispositions,
    owedClosedClips,
    benchmarks,
    paperSignals,
  });
}

async function loadWatchdogRest(auth: DeskRestAuth): Promise<LedgerWatchdog> {
  const [summary, breaches, missing, issues] = await Promise.all([
    restOptional(WATCHDOG_QUERIES.summary, auth),
    restOptional(WATCHDOG_QUERIES.breaches, auth),
    restOptional(WATCHDOG_QUERIES.missing, auth),
    restOptional(WATCHDOG_QUERIES.issues, auth),
  ]);
  return mapLedgerWatchdog({ summary, breaches, missing, issues });
}

/** Open lessons and the test each is linked to. The extra columns land in 20261209193000. */
export const LESSON_WAITS_QUERY =
  'v_open_lesson_tests?select=lesson_id,thesis_id,test_id,test_status,age_days,failure_reason,wait_kind,days_since_resolved,seed_reason&order=lesson_id.asc';

/** Before that migration the view has the five original columns. A 400 falls back here. */
export const LESSON_WAITS_QUERY_LEGACY =
  'v_open_lesson_tests?select=lesson_id,thesis_id,test_id,test_status,age_days&order=lesson_id.asc';

/** Shadow candidates. Optional until migration 20261023180000: a missing view leaves the Book line off. */
export const SHADOWS_QUERY =
  'v_shadow_candidates?select=candidate_key,lesson_id,test_id,thesis_id,steward,kind,checked,flagged,n,mean_delta_pct,lcb_delta_pct,clips_to_decide,promotable&order=lesson_id.asc';

/** Columns the Book line reads. Optional: before migration 20261019220000 this select 400s and the desk stays up. */
export const BENCHMARK_QUERY =
  'benchmark_closes?select=symbol,session_date,close&symbol=eq.SPY&order=session_date.desc&limit=1000';

export const PAPER_SIGNALS_QUERY =
  'quantanamo_paper_signals?select=session_date,rule_id,symbol,action,paper_price&order=session_date.asc&limit=500';

export const EARNINGS_QUERY =
  'equity_implied_moves?select=lot_id,symbol,report_date,report_timing,reported,straddle_price,underlying_price,expiry_date,expiry_gap_days,expiry_loose,realized_open_gap,realized_close_to_close,realized_implied_ratio,line_jumped,score_missing_reason&order=symbol.asc';

async function loadScorecardRest(auth: DeskRestAuth): Promise<StewardScorecardPayload> {
  const [stewards, weekly, trend, theses, forecast, gates] = await Promise.all([
    restOptional(SCORECARD_QUERIES.stewards, auth),
    restOptional(SCORECARD_QUERIES.weekly, auth),
    restOptional(SCORECARD_QUERIES.trend, auth),
    restOptional(SCORECARD_QUERIES.theses, auth),
    restOptional(SCORECARD_QUERIES.forecast, auth),
    restOptional(SCORECARD_QUERIES.gates, auth),
  ]);
  return mapStewardScorecard({ stewards, weekly, trend, theses, forecast, gates });
}

export type RestDeskBag = {
  theses: JsonObjectRow[];
  symbols: JsonObjectRow[];
  beliefs: JsonObjectRow[];
  evidence: JsonObjectRow[];
  scores: JsonObjectRow[];
  relations: JsonObjectRow[];
  runs: JsonObjectRow[];
  cloudRuns: JsonObjectRow[];
  cloudTasks: JsonObjectRow[];
  automations: JsonObjectRow[];
  catalysts: JsonObjectRow[];
  queue: JsonObjectRow[];
  lessons: JsonObjectRow[];
  postmortems: JsonObjectRow[];
  cycles: JsonObjectRow[];
  tests: JsonObjectRow[];
  artifacts: JsonObjectRow[];
  scenarios: JsonObjectRow[];
  agentRuns: JsonObjectRow[];
  accountLatest: JsonObjectRow[];
  accountFirst: JsonObjectRow[];
  positions: JsonObjectRow[];
  exposures: JsonObjectRow[];
  intents: JsonObjectRow[];
  proposals: JsonObjectRow[];
  fills: JsonObjectRow[];
  insights: JsonObjectRow[];
  predictions: JsonObjectRow[];
  riskControls: JsonObjectRow[];
  themes: JsonObjectRow[];
  ontologySymbols: JsonObjectRow[];
  candidates: JsonObjectRow[];
  actions: JsonObjectRow[];
  prediction: PredictionMarketsPayload;
  meme: MemeCoinsPayload;
  team: DeskTeamPayload;
  scorecard?: StewardScorecardPayload;
  watchdog?: LedgerWatchdog;
  earnings?: JsonObjectRow[];
  benchmarks?: JsonObjectRow[];
  paperSignals?: JsonObjectRow[];
  orrery?: OrreryBundle;
  lessonWaits?: JsonObjectRow[];
  clipDispositions?: JsonObjectRow[];
  owedClosedClips?: JsonObjectRow[];
  shadows?: JsonObjectRow[];
};

/** Read-only scorecard views. Optional: a ledger without the outcome migration serves []. */
export const SCORECARD_QUERIES = {
  stewards: 'v_steward_scorecard?select=*&order=sort_order.asc',
  weekly: 'v_steward_scorecard_weekly?select=steward,unit,week_start,iso_week,is_current,trades,priced_trades,wins,hit_rate,realized_pnl&order=week_start.desc,steward.asc&limit=60',
  trend: 'v_steward_trend?select=steward,recent_n,prior_n,recent_expectancy,prior_expectancy,thin,direction',
  theses: 'v_thesis_scorecard?select=thesis_id,name,steward,stated_confidence,results_confidence,outcome_implied_confidence,confidence_gap,priced_trades,wins,miscalibrated,thin,backtest_tests,backtest_trades,backtest_weight,backtest_mean_ret,backtest_effect,calibration_basis,expected_wins,expected_win_rate,calibration_trades,calibration_p&order=priced_trades.desc',
  forecast: 'v_decision_brier_vs_market?select=steward,decision,thesis_id,all_theses,n,brier,market_brier,brier_gap,skill,thin,excluded_no_book&order=steward.asc,decision.asc,all_theses.desc,thesis_id.asc.nullslast',
  gates: 'v_gate_report?select=steward,gate,skips,scored,would_have_won,would_have_won_rate,mean_outcome_pct,verdict,thesis_id,at_stake_pnl,unit,sd_outcome_pct,more_needed&order=steward.asc,scored.desc,skips.desc,gate.asc',
} as const;

/**
 * Phone Worker path. Operator audit tables stay empty. Strategy tests publish
 * as a slim result: survived / killed / queued, no placeholder or lookahead rows,
 * no parameter bag. Counts come from those rows — a finished test cannot read as 0.
 */
export function assemblePublicDeskFromRestBag(bag: Pick<
  RestDeskBag,
  | 'theses'
  | 'symbols'
  | 'beliefs'
  | 'lessons'
  | 'accountLatest'
  | 'accountFirst'
  | 'positions'
  | 'exposures'
  | 'intents'
  | 'fills'
  | 'themes'
  | 'candidates'
  | 'prediction'
  | 'meme'
  | 'team'
> & Partial<Pick<RestDeskBag,
  | 'runs'
  | 'cloudRuns'
  | 'automations'
  | 'cycles'
  | 'tests'
  | 'artifacts'
  | 'scenarios'
  | 'scorecard'
  | 'watchdog'
  | 'earnings'
  | 'lessonWaits'
  | 'shadows'
  | 'clipDispositions'
  | 'owedClosedClips'
>> & {
  benchmarks?: JsonObjectRow[];
  paperSignals?: JsonObjectRow[];
  orrery?: OrreryBundle;
}): DeskPayload {
  const mappedArtifacts = mapBacktestArtifacts(bag.artifacts ?? []);
  const mappedCycles = mapCycles(bag.cycles ?? []);
  const mappedTests = withMeasuredTests(
    mapTests(slimPublicTests(bag.tests ?? [])),
    mappedArtifacts,
    mappedCycles,
  );
  const publishedIds = new Set(mappedTests.map((row) => row.id));
  const mappedScenarios = mapScenarios(bag.scenarios ?? []).filter((row) => publishedIds.has(row.test_id));
  const testCounts = strategyTestCounts(mappedTests);
  const published = withScorecard(assembleDesk('postgrest', decorateDesk(bag.theses, bag.symbols, {
    beliefs: mapBeliefs(bag.beliefs),
    evidence: [],
    scores: [],
    relations: [],
    runs: mapRuns(bag.runs ?? []),
    cloud_runs: mapCloudRuns(bag.cloudRuns ?? []),
    cloud_tasks: [],
    automations: mapAutomations(bag.automations ?? []),
    catalysts: [],
    queue: [],
    lessons: mapLessons(bag.lessons),
    postmortems: [],
    cycles: mappedCycles.filter((row) => mappedTests.some((test) => test.cycle_id === row.id)),
    tests: mappedTests,
    backtest_artifacts: [],
    scenarios: mappedScenarios,
    agent_runs: [],
    ...bookFields(bag.accountLatest, bag.accountFirst, bag.positions, bag.exposures),
    intents: mapIntents(bag.intents),
    proposals: [],
    fills: mapFills(bag.fills),
    insights: [],
    predictions: [],
    risk_controls: [],
    ontology_themes: mapThemes(bag.themes),
    ontology_symbols: [],
    ontology_candidates: mapCandidates(bag.candidates),
    ontology_actions: [],
    counts: {
      sources: 0,
      symbols: 0,
      open_research: 0,
      tests_killed: testCounts.tests_killed,
      tests_survived: testCounts.tests_survived,
      tests_retired: testCounts.tests_retired,
      tests_queued: testCounts.tests_queued,
      scenario_cells: mappedScenarios.length,
      open_positions: 0,
      queued_tasks: 0,
    },
    lesson_waits: mapLessonWaits(bag.lessonWaits ?? []),
    shadows: mapShadowCandidates(bag.shadows ?? []),
    clip_dispositions: mapClipDispositions(bag.clipDispositions ?? []),
    owed_closed_clips: mapOwedClosedClips(bag.owedClosedClips ?? []),
  }, bag.prediction, bag.meme, bag.team)), bag.scorecard, bag.watchdog, bag.earnings);
  return {
    ...published,
    benchmarks: mapBenchmarkCloses(bag.benchmarks ?? []),
    paper_signals: mapPaperSignals(bag.paperSignals ?? []),
    ...(bag.orrery ? { orrery: bag.orrery } : {}),
  };
}

export function mapPaperSignals(rows: readonly JsonObjectRow[]): DeskPayload['paper_signals'] {
  const out: NonNullable<DeskPayload['paper_signals']> = [];
  for (const row of rows) {
    const session = typeof row.session_date === 'string' ? row.session_date.slice(0, 10) : '';
    const rule = typeof row.rule_id === 'string' ? row.rule_id : '';
    const symbol = typeof row.symbol === 'string' ? row.symbol : '';
    const action = row.action;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(session) || !rule || !symbol) continue;
    if (action !== 'buy' && action !== 'sell' && action !== 'flat') continue;
    const price = row.paper_price == null || row.paper_price === '' ? null : Number(row.paper_price);
    out.push({
      session_date: session,
      rule_id: rule,
      symbol,
      action,
      paper_price: price !== null && Number.isFinite(price) && price > 0 ? price : null,
    });
  }
  return out;
}

export function withScorecard(
  desk: DeskPayload,
  scorecard: StewardScorecardPayload | undefined,
  watchdog?: LedgerWatchdog,
  earnings?: JsonObjectRow[],
): DeskPayload {
  return {
    ...desk,
    scorecard: scorecard ?? emptyStewardScorecard(),
    watchdog: watchdog ?? emptyLedgerWatchdog(),
    earnings: mapEarnings(earnings ?? []),
  };
}

export function assembleDeskFromRestBag(bag: RestDeskBag): DeskPayload {
  const mappedTests = mapTests(bag.tests);
  const mappedArtifacts = mapBacktestArtifacts(bag.artifacts);
  const {
    theses, symbols, evidence, scores, relations, runs, cloudRuns, cloudTasks,
    automations, catalysts, queue, lessons, postmortems, cycles, scenarios,
    agentRuns, accountLatest, accountFirst, positions, exposures, intents,
    proposals, fills, insights, predictions, riskControls, themes,
    ontologySymbols, candidates, actions, prediction, meme, team,
  } = bag;
  const built = withScorecard(assembleDesk('postgrest', decorateDesk(theses, symbols, {
    beliefs: mapBeliefs(bag.beliefs),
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
    tests: mappedTests,
    backtest_artifacts: mappedArtifacts,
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
      sources: 0,
      symbols: ontologySymbols.length,
      open_research: mapQueue(queue).filter((row) => row.status === 'open').length,
      tests_killed: mappedTests.filter((row) => row.status === 'killed').length,
      tests_survived: mappedTests.filter((row) => row.status === 'survived').length,
      tests_retired: mappedTests.filter((row) => row.status === 'retired').length,
      scenario_cells: mapScenarios(scenarios).length,
      open_positions: mapPositions(positions).length,
      queued_tasks: mapCloudTasks(cloudTasks).filter((row) =>
        row.status === 'queued' || row.status === 'running',
      ).length,
    },
    lesson_waits: mapLessonWaits(bag.lessonWaits ?? []),
    shadows: mapShadowCandidates(bag.shadows ?? []),
    clip_dispositions: mapClipDispositions(bag.clipDispositions ?? []),
    owed_closed_clips: mapOwedClosedClips(bag.owedClosedClips ?? []),
  }, prediction, meme, team)), bag.scorecard, bag.watchdog, bag.earnings);
  return {
    ...built,
    benchmarks: mapBenchmarkCloses(bag.benchmarks ?? []),
    paper_signals: mapPaperSignals(bag.paperSignals ?? []),
    ...(bag.orrery ? { orrery: bag.orrery } : {}),
  };
}

async function loadTeamRest(auth: DeskRestAuth): Promise<DeskTeamPayload> {
  const [agents, domains, stewards, accounts] = await Promise.all([
    restOptional('desk_agents?select=id,slug,display_name,role_title,charter,accent,avatar_key,status,heartbeat_at,sort_order,meta&order=sort_order.asc,slug.asc', auth),
    restOptional('desk_domains?select=id,slug,name,kind,description,accent,status,sort_order,meta&order=sort_order.asc,slug.asc', auth),
    restOptional('desk_domain_stewards?select=id,domain_id,agent_id,is_primary,assigned_at,ended_at,note&ended_at=is.null&order=assigned_at.asc,id.asc', auth),
    restOptional('desk_accounts?select=id,domain_id,account_key,label,currency,status&order=account_key.asc', auth),
  ]);
  return assembleTeam({ agents, domains, stewards, accounts });
}

async function loadMemeCoinsRest(auth: DeskRestAuth): Promise<MemeCoinsPayload> {
  const [tokens, positions, orders, fills, pnl, pnlFirst, notes] = await Promise.all([
    restOptional('meme_tokens?select=id,venue,mint,symbol,name,status,bonding_curve_status,graduated_at,last_price_sol,last_mcap_sol,last_marked_at,thesis_id,kill_criteria&order=updated_at.desc&limit=200', auth),
    restOptional('meme_positions?select=id,token_id,account_key,thesis_id,status,quantity,average_cost_sol,mark_sol,mark_at,opened_at,closed_at,thesis_text,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200', auth),
    restOptional('meme_orders?select=id,token_id,account_key,thesis_id,side,order_type,size_sol,size_tokens,price_sol,status,mode,venue_order_id,submitted_at,created_at&order=created_at.desc&limit=200', auth),
    restOptional('meme_fills?select=id,order_id,position_id,account_key,side,quantity,price_sol,fee_sol,executed_at&order=executed_at.desc&limit=200', auth),
    restOptional(`meme_pnl?select=id,account_key,as_of,realized,unrealized,fees,cash_sol,equity_sol,notes&order=as_of.desc,id.desc&limit=${PNL_TAIL_LIMIT}`, auth),
    restOptional('meme_pnl?select=id,account_key,as_of,realized,unrealized,fees,cash_sol,equity_sol,notes&order=as_of.asc,id.asc&limit=1', auth),
    restOptional('meme_notes?select=id,token_id,thesis_id,note_type,title,body,created_at&order=created_at.desc&limit=80', auth),
  ]);
  const window = attachPnlStart(pnl, pnlFirst[0] ?? null, PNL_TAIL_LIMIT);
  return mapMemeCoins({
    tokens,
    positions,
    orders,
    fills,
    pnl: window.pnl,
    pnl_start: window.pnl_start,
    notes,
  });
}

async function loadPredictionMarketsRest(auth: DeskRestAuth): Promise<PredictionMarketsPayload> {
  const [markets, positions, orders, fills, pnl, pnlFirst, notes] = await Promise.all([
    restOptional('pm_markets?select=id,venue,slug,question,status,close_time,last_yes,last_no,last_marked_at,thesis_id,rules_summary&order=close_time.asc.nullslast&limit=200', auth),
    restOptional('pm_positions?select=id,market_id,account_key,thesis_id,outcome,status,quantity,average_cost,mark,mark_at,opened_at,closed_at,thesis_text,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200', auth),
    restOptional('pm_orders?select=id,market_id,thesis_id,outcome,side,order_type,size,price,status,mode,venue_order_id,submitted_at,created_at&order=created_at.desc&limit=200', auth),
    restOptional('pm_fills?select=id,order_id,position_id,outcome,side,quantity,price,executed_at&order=executed_at.desc&limit=200', auth),
    restOptional(`pm_pnl?select=id,account_key,as_of,realized,unrealized,fees,cash,equity,notes&order=as_of.desc,id.desc&limit=${PNL_TAIL_LIMIT}`, auth),
    restOptional('pm_pnl?select=id,account_key,as_of,realized,unrealized,fees,cash,equity,notes&order=as_of.asc,id.asc&limit=1', auth),
    restOptional('pm_notes?select=id,market_id,thesis_id,note_type,title,body,created_at&order=created_at.desc&limit=80', auth),
  ]);
  const window = attachPnlStart(pnl, pnlFirst[0] ?? null, PNL_TAIL_LIMIT);
  return mapPredictionMarkets({
    markets,
    positions,
    orders,
    fills,
    pnl: window.pnl,
    pnl_start: window.pnl_start,
    notes,
  });
}

export function bookFields(
  latestRows: JsonObjectRow[],
  firstRows: JsonObjectRow[],
  positionRows: JsonObjectRow[],
  exposureRows: JsonObjectRow[],
) {
  const snapshots = mapAccounts(latestRows);
  const starting = mapAccount(firstRows);
  const positions = mapPositions(positionRows);
  const exposures = latestBookExposures(mapExposures(exposureRows));
  const book = assembleBookPerformance({
    snapshotsNewestFirst: snapshots,
    starting,
    exposures,
  });
  return {
    account: book.observed_at
      ? snapshotForBook(snapshots, book.observed_at)
      : snapshots[0] ?? starting,
    snapshots,
    book,
    positions,
    exposures,
  };
}

export function decorateDesk(
  thesisRows: JsonObjectRow[],
  symbolRows: JsonObjectRow[],
  body: Omit<DeskPayload, 'generated_at' | 'source' | 'routines' | 'theses' | 'fill_log' | 'team'>,
  prediction: PredictionMarketsPayload = emptyPredictionMarkets(),
  meme: MemeCoinsPayload = emptyMemeCoins(),
  team: DeskTeamPayload = emptyTeam(),
): Omit<DeskPayload, 'generated_at' | 'source' | 'routines'> {
  const theses = attachThesisLots(mapTheses(thesisRows, symbolRows), {
    links: mapThesisSymbolLinks(symbolRows),
    proposals: body.proposals,
    exposures: body.exposures,
  });
  const fillLog = assembleFillLog({ fills: body.fills, intents: body.intents });
  const withPrediction = hydratePredictionDesk(theses, fillLog, prediction);
  return {
    ...body,
    team,
    ...hydrateMemeDesk(withPrediction.theses, withPrediction.fill_log, meme),
    prediction_markets: withPrediction.prediction_markets,
  };
}

export function assembleDesk(
  source: DeskPayload['source'],
  body: Omit<DeskPayload, 'generated_at' | 'source' | 'routines'>,
): DeskPayload {
  return {
    ...body,
    owed_closed_clips: body.owed_closed_clips ?? [],
    closed_clip_feedback: listClosedClipFeedback({
      ...body,
      owed: body.owed_closed_clips ?? [],
    }),
    generated_at: new Date().toISOString(),
    source,
    routines: assembleRoutines({
      runs: body.runs,
      automations: body.automations,
      cloudRuns: body.cloud_runs,
    }),
    counts: {
      ...body.counts,
      open_positions: body.exposures.length
        + openPredictionCount(body.prediction_markets ?? emptyPredictionMarkets())
        + openMemeCount(body.meme_coins ?? emptyMemeCoins()),
    },
  };
}
