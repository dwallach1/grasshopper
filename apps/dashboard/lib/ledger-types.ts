import type { DeskVenue } from './desk-venue';
import type { MemeCoinsPayload } from './meme-book';
import type { PredictionMarketsPayload } from './prediction-book';
import type { ParsedRunNotes } from './run-notes';
import type { ThesisStatus } from './thesis-status';

export type ThesisSymbolLink = {
  thesis_id: string;
  symbol: string;
  role: string;
};

export type ThesisLot = {
  symbol: string;
  side: string;
  quantity: number;
  average_cost: number | null;
  invested: number | null;
  mark: number | null;
  pnl: number | null;
  note: string;
  venue?: DeskVenue;
};

export type ThesisRow = {
  id: string;
  name: string;
  summary: string;
  status: ThesisStatus;
  /** Display number: the results score when scored, else the steward's stated view (migration 41). */
  confidence: number;
  /** The steward's stated view. Never opens the QUANTANAMO gate. */
  stated_confidence?: number | null;
  /** Earned results score (expected return per trade); null = unscored (< 3 effective trades). */
  results_confidence?: number | null;
  time_horizon: string;
  stance: string;
  variant_perception: string | null;
  falsifier: string | null;
  created_at: string;
  updated_at: string;
  symbols: string[];
  lots: ThesisLot[];
  /** QUANTANAMO and/or ODDSBORNE. Default equity when omitted. */
  venues?: DeskVenue[];
};

export type ThesisEvidenceRow = {
  id: number;
  thesis_id: string;
  evidence_type: string;
  direction: string;
  summary: string;
  source_url: string | null;
  confidence: number;
  created_at: string;
};

export type ThesisScoreRow = {
  id: number;
  thesis_id: string;
  scored_at: string;
  confidence: number;
  momentum: number;
  evidence_quality: number;
  catalyst_strength: number;
  portfolio_fit: number;
  risk: number;
  notes: string | null;
};

export type ThesisRelationRow = {
  src_thesis_id: string;
  dst_thesis_id: string;
  relation_type: string;
  strength: number;
  rationale: string;
};

export type RunRow = {
  id: number;
  run_type: string;
  started_at: string;
  completed_at: string | null;
  notes: string | null;
  parsed: ParsedRunNotes;
};

export type CloudRunRow = {
  id: string;
  trigger_key: string;
  trigger_source: string;
  market_slot: string | null;
  mode: string;
  status: string;
  scheduled_for: string | null;
  started_at: string | null;
  completed_at: string | null;
  error_text: string | null;
  summary: string;
};

export type CloudTaskRow = {
  id: string;
  run_id: string;
  task_type: string;
  entity_type: string | null;
  entity_key: string | null;
  status: string;
  attempt_count: number;
  error_text: string | null;
  queued_at: string;
  started_at: string | null;
  completed_at: string | null;
};

export type AutomationRow = {
  id: string;
  name: string;
  status: string;
  rrule: string;
  model: string | null;
  next_run_at: string | null;
  last_run_at: string | null;
};

export type CatalystRow = {
  id: number;
  thesis_id: string | null;
  symbol: string | null;
  catalyst_type: string;
  event_date: string | null;
  summary: string;
  source: string;
  status: string;
  created_at: string;
};

export type QueueRow = {
  id: number;
  priority: number;
  status: string;
  topic: string;
  reason: string;
  source: string;
  created_at: string;
  updated_at: string;
};

export type LessonRow = {
  id: number;
  cycle_id: number;
  test_id: number | null;
  thesis_id: string;
  lesson_type: string;
  summary: string;
  market_regime: string | null;
  incorporated: boolean;
  /** Set when the lesson was retired. Absent on a payload from before that column. */
  retired_at?: string | null;
  /** Set when the lesson was kept as a seed. Absent until that column is selected. */
  seed_kept_at?: string | null;
  /** Closed position_episodes id this lesson names. Absent until that column is selected. */
  episode_id?: string | null;
  created_at: string;
};

export type PostmortemRow = {
  id: number;
  trade_proposal_id: number | null;
  thesis_id: string | null;
  created_at: string;
  outcome: string;
  lesson: string;
};

/** `external_key`, `preregistered_at`, and `iteration` are null when the public bundle omits them. */
export type CycleRow = {
  id: number;
  external_key: string | null;
  thesis_id: string;
  hypothesis: string;
  preregistered_outcome: string;
  preregistered_at: string | null;
  stage: string;
  status: string;
  iteration: number | null;
  market_regime: string | null;
};

export type JsonScalar = string | number | boolean | null;
export type JsonBag = {
  [key: string]: JsonScalar | JsonScalar[] | JsonBag | JsonBag[] | undefined;
};

export type PerTradeStats = {
  n: number | null;
  unit: 'pts' | 'percent' | null;
  mean: number | null;
  ci90: [number, number] | null;
  hit: number | null;
  hit_other: number | null;
};

export type StrategyTestRow = {
  id: number;
  external_key: string;
  cycle_id: number;
  variant_label: string;
  status: string;
  total_return: number | null;
  max_drawdown: number | null;
  deflated_sharpe: number | null;
  cost_multiplier: number;
  stress_regime: string | null;
  failure_reason: string | null;
  autopsy: string | null;
  tested_at: string;
  price_source: string | null;
  window_start: string | null;
  window_end: string | null;
  symbols: string[] | null;
  params_json: JsonBag | null;
  /** Plain per-trade result. The compounded book, when present, is `book`. */
  result?: string | null;
  per_trade?: PerTradeStats | null;
  book?: string | null;
};

export type BacktestArtifactKind =
  | 'summary_json'
  | 'equity_curve'
  | 'trades'
  | 'daily_returns'
  | 'params_json'
  | 'price_source'
  | 'chart_svg';

export type BacktestArtifactRow = {
  id: number;
  test_id: number;
  thesis_id: string | null;
  artifact_kind: BacktestArtifactKind;
  title: string;
  mime_type: string;
  payload_json: JsonBag | null;
  payload_items: JsonBag[] | null;
  payload_text: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  source: string;
  created_at: string;
};

export type EquityPoint = {
  t: string | null;
  equity: number;
  drawdown: number | null;
};

export type BacktestTrade = {
  t: string | null;
  symbol: string | null;
  side: string | null;
  qty: number | null;
  price: number | null;
  reason: string | null;
};

export type BacktestMetric = {
  key: string;
  numeric: number | null;
  text: string | null;
};

export type BacktestParam = {
  key: string;
  value: string | null;
};

export type BacktestPriceSource = {
  tickers: string[] | null;
  interval: string | null;
  bar_start: string | null;
  bar_end: string | null;
  source: string | null;
  label: string | null;
};

export type BacktestView = {
  test: StrategyTestRow;
  thesis_id: string | null;
  thesis_name: string | null;
  artifact_kinds: BacktestArtifactKind[];
  artifact_count: number;
  window_start: string | null;
  window_end: string | null;
  symbols: string[] | null;
  price_source_column: string | null;
  total_return: number | null;
  max_drawdown: number | null;
  trade_count: number | null;
  summary: BacktestMetric[];
  equity_points: EquityPoint[];
  chart_svg: string | null;
  trades: BacktestTrade[];
  params: BacktestParam[];
  price_source: BacktestPriceSource | null;
};

export type TestScenarioRow = {
  id: number;
  test_id: number;
  scenario_key: string;
  market_regime: string;
  cost_multiplier: number;
  outcome: string;
  metric_value: number | null;
  breach_type: string | null;
};

export type AgentRunRow = {
  id: number;
  cycle_id: number;
  agent_role: string;
  independence_group: string | null;
  price_blinded: boolean;
  status: string;
  summary: string;
  created_at: string;
};

export type AccountRow = {
  observed_at: string;
  account_label: string;
  total_value: number;
  equity_value: number;
  cash: number;
  buying_power: number;
  source: string;
};

export type BookNameLine = {
  symbol: string;
  quantity: number;
  average_cost: number | null;
  cost: number | null;
  mark: number | null;
  pnl: number | null;
  note: string;
  venue?: DeskVenue;
};

export type BookPerformance = {
  account_label: string | null;
  observed_at: string | null;
  last4: string | null;
  buying_power: number | null;
  starting_nav: number | null;
  current_nav: number | null;
  cash: number | null;
  deployed: number | null;
  vs_start: number | null;
  vs_start_note: string;
  day_pnl: number | null;
  day_pnl_note: string;
  vs_cost: number | null;
  vs_cost_note: string;
  names: BookNameLine[];
};

export type DeskRoutine = {
  id: string;
  name: string;
  cadence: string;
  status: 'live' | 'retired';
  last_run_at: string | null;
  last_run_type: string | null;
  last_outcome: string | null;
  last_summary: string | null;
};

export type PositionRow = {
  id: string;
  account_key: string;
  symbol: string;
  status: string;
  quantity: number;
  average_cost: number | null;
  opened_at: string | null;
  closed_at: string | null;
  next_review_at: string | null;
  thesis_id: string | null;
  untagged?: string | null;
  /** Steward-written per-lot invalidation (position_episodes.invalidation_price / _note). */
  invalidation_price?: number | null;
  invalidation_note?: string | null;
};

export type ExposureRow = {
  symbol: string;
  quantity: number;
  average_buy_price: number | null;
  last_price: number | null;
  observed_at: string;
  account_last4: string;
};

export type IntentRow = {
  id: string;
  account_key: string;
  symbol: string;
  side: string;
  status: string;
  mode: string;
  notional: number | null;
  quantity: number | null;
  order_type: string;
  broker_order_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ProposalRow = {
  id: number;
  thesis_id: string | null;
  symbol: string;
  side: string;
  notional: number;
  order_type: string;
  status: string;
  rationale: string;
  created_at: string;
};

export type FillRow = {
  id: string;
  trade_intent_id: string;
  quantity: number;
  price: number;
  executed_at: string;
};

export type FillLogRow = {
  id: string;
  at: string;
  symbol: string;
  side: string;
  quantity: number | null;
  price: number | null;
  notional: number | null;
  status: string;
  source: 'broker_fill' | 'filled_intent' | 'prediction_fill' | 'meme_fill';
  note: string;
  venue?: DeskVenue;
};

export type DeskTapeEvent = {
  key: string;
  venue: DeskVenue;
  name: string;
  kind: string;
  when: string | null;
  thesis_id: string | null;
  status: string;
  summary: string;
};

export type DeskLessonLine = {
  key: string;
  venue: DeskVenue;
  thesis_id: string | null;
  kind: string;
  regime: string | null;
  pending: boolean;
  summary: string;
};

export type InsightRow = {
  id: number;
  title: string;
  summary: string;
  insight_type: string;
  novelty: number;
  confidence: number;
  status: string;
};

export type PredictionRow = {
  id: number;
  thesis_id: string;
  statement: string;
  target_date: string | null;
  probability: number;
  status: string;
};

export type RiskControlRow = {
  id: number;
  control_key: string;
  scope: string;
  control_type: string;
  threshold_json: string;
  enforcement_level: string;
  status: string;
};

export type OntologyThemeRow = {
  id: string;
  thesis_id: string | null;
  kind: string;
  name: string;
  description: string;
  status: string;
  match_threshold: number;
  auto_promote_sources: number;
};

export type OntologySymbolRow = {
  symbol: string;
  status: string;
  mention_count: number;
  source_count: number;
  first_seen_at: string;
  last_seen_at: string;
};

export type OntologyCandidateRow = {
  id: number;
  candidate_type: string;
  candidate_key: string;
  proposed_theme_id: string | null;
  proposed_label: string;
  proposed_description: string;
  score: number;
  evidence_count: number;
  source_count: number;
  status: string;
  last_seen_at: string;
  review_note: string | null;
  /** Membership label is a verified listed equity (`public.listed_equities`). */
  listed_equity?: boolean | null;
};

export type OntologyActionRow = {
  id: number;
  actor_id: string;
  entity_type: string;
  entity_key: string;
  action: string;
  created_at: string;
};

export type DeskCounts = {
  sources: number;
  symbols: number;
  open_research: number;
  tests_killed: number;
  tests_survived: number;
  /** Strategy tests set aside with status `retired`. Not a kill and not a survival. */
  tests_retired?: number;
  /** Strategy tests still `queued`. Placeholder and lookahead rows are not counted. */
  tests_queued?: number;
  scenario_cells: number;
  open_positions: number;
  queued_tasks: number;
};

export type DeskDomainRow = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  description: string;
  accent: string;
  status: string;
  sort_order: number;
  meta: JsonBag;
};

export type DeskAgentRow = {
  id: string;
  slug: string;
  display_name: string;
  role_title: string;
  charter: string;
  accent: string;
  avatar_key: string;
  status: string;
  heartbeat_at: string | null;
  sort_order: number;
  meta: JsonBag;
};

export type DeskStewardRow = {
  id: string;
  domain_id: string;
  agent_id: string;
  is_primary: boolean;
  assigned_at: string;
  ended_at: string | null;
  note: string | null;
};

export type DeskAccountCatalogRow = {
  id: string;
  domain_id: string;
  account_key: string;
  label: string;
  currency: string;
  status: string;
};

/** Domain-agnostic roster. Stewardship is soft — reassign, do not rename tables. */
export type DeskTeamPayload = {
  agents: DeskAgentRow[];
  domains: DeskDomainRow[];
  stewards: DeskStewardRow[];
  accounts: DeskAccountCatalogRow[];
};

/** One `equity_implied_moves` row: the priced earnings move, and the realized move once scored. */
export type PaperSignalRow = {
  session_date: string;
  rule_id: string;
  symbol: string;
  action: 'buy' | 'sell' | 'flat';
  paper_price: number | null;
};

export type EquityEarningsRow = {
  lot_id: string;
  symbol: string;
  report_date: string | null;
  report_timing: 'am' | 'pm' | null;
  reported: boolean;
  straddle_price: number | null;
  underlying_price: number | null;
  expiry_date: string | null;
  expiry_gap_days: number | null;
  expiry_loose: boolean;
  realized_open_gap: number | null;
  realized_close_to_close: number | null;
  realized_implied_ratio: number | null;
  line_jumped: boolean | null;
  score_missing_reason: string | null;
};

export type DeskPayload = {
  generated_at: string;
  source: 'postgres' | 'postgrest' | 'snapshot';
  /** ODDSBORNE `pm_*` snapshot. Empty object when those tables are missing. */
  prediction_markets?: PredictionMarketsPayload;
  /** BANDIT `meme_*` snapshot. Empty object when those tables are missing. */
  meme_coins?: MemeCoinsPayload;
  /** `desk_agents` / `desk_domains` roster. Empty object when those tables are missing. */
  team?: DeskTeamPayload;
  /** `v_steward_*` / `v_thesis_scorecard` outcome ledger. Measurement only. Empty when views are missing. */
  scorecard?: import('./steward-scorecard').StewardScorecardPayload;
  /** `v_ledger_watchdog` backstop counts + breach / missing-invalidation lists. Read-only. */
  watchdog?: import('./ledger-watchdog').LedgerWatchdog;
  /** Open-lot earnings prints. Empty until `equity_implied_moves` is readable. */
  earnings?: EquityEarningsRow[];
  /** Official SPY closes. Empty until `benchmark_closes` is readable. Not a filled series. */
  benchmarks?: import('./desk-curve').BenchmarkClose[];
  /** Phase-3 paper buys and sells. Empty until that table is readable. Not a live order. */
  paper_signals?: PaperSignalRow[];
  /** Stored orrery series. Each block is null with missing_reason when the table is absent. */
  orrery?: import('@quantanamo/contracts/orrery').OrreryBundle;
  /** Open lessons and the test each one waits on. Empty until `v_open_lesson_tests` is readable. */
  lesson_waits?: import('./lesson-waits').LessonWait[];
  /** Shadow candidates and their running tally. Empty until `v_shadow_candidates` is readable. */
  shadows?: import('./shadow-tally').ShadowCandidate[];
  theses: ThesisRow[];
  /** Lean belief_updates. Public snapshot keeps this (playbook rules + trail). */
  beliefs: import('./beliefs').BeliefUpdateRow[];
  /** Steward no-lesson marks for closed equity clips. Empty until that table is readable. */
  clip_dispositions?: import('./closed-clip-feedback').ClosedClipDisposition[];
  /** Rows of v_owed_closed_clip_feedback. The same list private.owed_closed_clip_feedback returns. Empty until that view is readable. */
  owed_closed_clips?: import('./closed-clip-feedback').OwedClosedClip[];
  /** Chip per closed equity clip already on this bundle. `lesson owed` only when the episode is in owed_closed_clips. */
  closed_clip_feedback?: import('./closed-clip-feedback').ClosedClipFeedbackRow[];
  evidence: ThesisEvidenceRow[];
  scores: ThesisScoreRow[];
  relations: ThesisRelationRow[];
  runs: RunRow[];
  cloud_runs: CloudRunRow[];
  cloud_tasks: CloudTaskRow[];
  automations: AutomationRow[];
  catalysts: CatalystRow[];
  queue: QueueRow[];
  lessons: LessonRow[];
  postmortems: PostmortemRow[];
  cycles: CycleRow[];
  tests: StrategyTestRow[];
  backtest_artifacts: BacktestArtifactRow[];
  scenarios: TestScenarioRow[];
  agent_runs: AgentRunRow[];
  account: AccountRow | null;
  snapshots: AccountRow[];
  book: BookPerformance;
  positions: PositionRow[];
  exposures: ExposureRow[];
  intents: IntentRow[];
  proposals: ProposalRow[];
  fills: FillRow[];
  fill_log: FillLogRow[];
  insights: InsightRow[];
  predictions: PredictionRow[];
  risk_controls: RiskControlRow[];
  routines: DeskRoutine[];
  ontology_themes: OntologyThemeRow[];
  ontology_symbols: OntologySymbolRow[];
  ontology_candidates: OntologyCandidateRow[];
  ontology_actions: OntologyActionRow[];
  counts: DeskCounts;
};
