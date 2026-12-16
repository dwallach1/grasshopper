/**
 * desk.raw.v3 — the raw ledger rows the public desk reads.
 *
 * The edge function (supabase/functions/desk-public-rest/raw.ts) SELECTs these
 * columns and nothing else, filtered to the Agentic 7638 book, PLTR removed.
 * Postgres numerics arrive as strings; every derived figure goes through num().
 * Nothing here is pre-computed: every view is derived client-side (derive.ts).
 */

export type Num = string | number | null | undefined;

export interface RawSnapshot {
  observed_at: string;
  total_value: Num;
  equity_value?: Num;
  cash: Num;
  buying_power?: Num;
}

export interface RawExposure {
  observed_at: string;
  symbol: string;
  quantity: Num;
  average_buy_price: Num;
  last_price: Num;
}

export interface RawStarter {
  n?: number;
  of?: number;
  week?: string;
  label?: string;
  gate_score?: number;
  gate_threshold?: number;
  below_confidence_gate?: boolean;
}

export interface RawEpisode {
  id: string;
  symbol: string;
  status: string;
  quantity: Num;
  average_cost: Num;
  opened_at: string | null;
  closed_at: string | null;
  thesis_id: string | null;
  invalidation_price: Num;
  invalidation_note: string | null;
  max_stake_at_entry?: Num;
  starter?: RawStarter | null;
  earnings_hold?: boolean | null;
  expected_move?: Num;
  next_report?: string | null;
  sector?: string | null;
  thesis_lane?: string | null;
  risk_basis?: string | null;
  seat?: string | null;
  lot_slot?: string | null;
  cost_usd?: Num;
}

export interface RawIntent {
  id: string;
  position_episode_id: string | null;
  symbol: string;
  side: string;
  status: string;
  mode?: string | null;
  notional: Num;
  quantity: Num;
  order_type?: string | null;
  created_at: string;
}

export interface RawFill {
  id: string;
  trade_intent_id: string;
  quantity: Num;
  price: Num;
  executed_at: string;
}

export interface RawOutcome {
  id: string;
  instrument: string;
  thesis_id: string | null;
  opened_at: string | null;
  closed_at: string | null;
  cost: Num;
  proceeds: Num;
  fees?: Num;
  realized_pnl: Num;
  exit_reason: string | null;
  source_id?: string | null;
  price_at_entry?: Num;
}

export interface RawRisk {
  lot_id: string;
  symbol: string;
  ratchet_stage: string | null;
  line_price: Num;
  line_reason: string | null;
  high_water_price: Num;
  risk_to_stop_usd: Num;
  is_earnings_hold: boolean | null;
  seat_index: number | null;
  changed_at: string;
}

export interface RawImplied {
  lot_id: string | null;
  symbol: string;
  report_date: string | null;
  report_timing: string | null;
  reported: boolean | null;
  straddle_price: Num;
  underlying_price: Num;
  realized_open_gap?: Num;
  realized_implied_ratio?: Num;
  line_jumped?: boolean | null;
}

export interface RawCatalyst {
  id: number | string;
  symbol: string;
  catalyst_type: string;
  event_date: string;
  summary: string | null;
  status: string | null;
  thesis_id?: string | null;
}

export interface RawRule {
  rule_id: string;
  title: string;
  purpose: string | null;
  mechanism: string | null;
  status: string | null;
  verdict: string | null;
  ruling_summary: string | null;
  ruling_date: string | null;
  next_review_date?: string | null;
  updated_at?: string | null;
}

export interface RawLesson {
  id: number | string;
  thesis_id: string | null;
  lesson_type: string | null;
  summary: string;
  market_regime?: string | null;
  incorporated: boolean | null;
  retired_at: string | null;
  created_at: string;
}

export interface RawQueue {
  id: number | string;
  priority: number | null;
  status: string;
  topic: string;
  reason: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface RawNarration {
  id: string;
  ts: string;
  steward: string;
  kind: string;
  text: string;
  symbol: string | null;
  severity?: string | null;
}

export interface RawLetter {
  steward: string;
  session_date: string;
  body: string;
  numbers?: Record<string, unknown> | null;
  published_at?: string | null;
}

export interface RawBench {
  symbol: string;
  session_date: string;
  close: Num;
}

export interface RawRun {
  id: number | string;
  run_type: string;
  started_at: string;
  completed_at: string | null;
}

export interface RawAgent {
  slug: string;
  display_name: string;
  role_title?: string | null;
  accent?: string | null;
  status?: string | null;
  heartbeat_at?: string | null;
}

export interface RawTables {
  account_snapshots: RawSnapshot[];
  portfolio_exposure: RawExposure[];
  position_episodes: RawEpisode[];
  trade_intents: RawIntent[];
  broker_fills: RawFill[];
  trade_outcomes: RawOutcome[];
  lot_risk_state: RawRisk[];
  equity_implied_moves: RawImplied[];
  catalysts: RawCatalyst[];
  desk_rules: RawRule[];
  research_lessons: RawLesson[];
  research_queue: RawQueue[];
  agent_narration: RawNarration[];
  daily_letter: RawLetter[];
  benchmark_closes: RawBench[];
  runs: RawRun[];
  desk_agents: RawAgent[];
}

export type RawTableName = keyof RawTables;

export const RAW_TABLES: readonly RawTableName[] = [
  'account_snapshots', 'portfolio_exposure', 'position_episodes', 'trade_intents', 'broker_fills',
  'trade_outcomes', 'lot_risk_state', 'equity_implied_moves', 'catalysts', 'desk_rules',
  'research_lessons', 'research_queue', 'agent_narration', 'daily_letter', 'benchmark_closes',
  'runs', 'desk_agents',
];

export const RAW_SCHEMA = 'desk.raw.v3' as const;

export interface RawDesk {
  schema: typeof RAW_SCHEMA;
  generated_at: string;
  account: string;
  tables: RawTables;
  /** table -> reason it could not be read (the view shows "no signal" there, never 0). */
  missing: Partial<Record<RawTableName, string>>;
}
