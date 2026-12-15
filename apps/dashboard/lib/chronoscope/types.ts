/**
 * Chronoscope domain. Every traced number cites the ledger row it was copied from.
 * A missing print stays null. Nothing here is a blended price or a filled-in NAV.
 */

export const CHRONOSCOPE_PLAY_MS = 60_000;

export const REPLAY_PACK_VERSION = 1;

/** Phone replay pack, gzipped JSON. Matches the ORRERY iPhone budget. */
export const REPLAY_GZIP_BUDGET_BYTES = 300 * 1024;

/** Serialized session payload the phone keeps. Under this per 100 sessions. */
export const REPLAY_JSON_PER_100_SESSIONS_BYTES = 500 * 1024;

export const REPLAY_TEXT_CAP = 180;

export const PLAY_SPEEDS = [0.25, 0.5, 1, 2, 4, 8] as const;

export type PlaySpeed = (typeof PLAY_SPEEDS)[number];

export type ChronoscopeKind =
  | 'snapshot'
  | 'daily'
  | 'fill'
  | 'entry'
  | 'exit'
  | 'pass'
  | 'lesson'
  | 'benchmark'
  | 'lot_mark'
  | 'narration'
  | 'decision'
  | 'outcome'
  | 'gap';

export type StoredRef = {
  table: string;
  row_id: string;
  column: string;
  observed_at: string;
};

export type TracedNumber = {
  value: number;
  ref: StoredRef;
};

export type SnapshotPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  account_label: string;
  nav: TracedNumber;
  cash: TracedNumber;
  equity: TracedNumber;
  buying_power: TracedNumber;
};

export type DailyLotPrint = {
  session_date: string;
  episode_id: string | null;
  symbol: string;
  quantity: TracedNumber | null;
  mark: TracedNumber | null;
  line: TracedNumber | null;
  stage: TracedNumber | null;
};

export type DailyPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  steward: string;
  nav: TracedNumber;
  cash: TracedNumber | null;
  deployed_pct: TracedNumber | null;
  hwm: TracedNumber | null;
  drawdown_pct: TracedNumber | null;
  realized_pnl_day: TracedNumber | null;
  spy: TracedNumber | null;
  lots: DailyLotPrint[];
};

export type FillPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  symbol: string | null;
  side: string | null;
  quantity: TracedNumber;
  price: TracedNumber;
};

export type EpisodePrint = {
  row_id: string;
  symbol: string | null;
  status: string;
  quantity: TracedNumber | null;
  average_cost: TracedNumber | null;
  line: TracedNumber | null;
  opened_at: string | null;
  opened_ms: number | null;
  closed_at: string | null;
  closed_ms: number | null;
};

export type PassPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  symbol: string | null;
  reason: string | null;
  table: string;
};

export type LessonPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  lesson_type: string | null;
  summary: string;
};

export type SpyPrint = {
  row_id: string;
  session_date: string;
  at: string;
  at_ms: number;
  close: TracedNumber;
  table: string;
};

export type LotMarkPrint = {
  row_id: string;
  episode_id: string | null;
  symbol: string | null;
  session_date: string;
  at: string;
  at_ms: number;
  open: TracedNumber | null;
  high: TracedNumber | null;
  low: TracedNumber | null;
  close: TracedNumber | null;
  prev_close: TracedNumber | null;
  day_change_pct: TracedNumber | null;
};

export type NarrationPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  kind: string | null;
  text: string;
};

export type DecisionPrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  symbol: string | null;
  action: string;
  reason: string | null;
  candidate_id: string | null;
  table: string;
};

export type OutcomePrint = {
  row_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  symbol: string | null;
  realized_pnl: TracedNumber;
};

export type ExposurePrint = {
  row_id: string;
  symbol: string;
  session_date: string;
  at: string;
  at_ms: number;
  quantity: TracedNumber | null;
  average_cost: TracedNumber | null;
  mark: TracedNumber | null;
};

export type ChronoscopeLedger = {
  snapshots: SnapshotPrint[];
  daily: DailyPrint[];
  fills: FillPrint[];
  episodes: EpisodePrint[];
  passes: PassPrint[];
  lessons: LessonPrint[];
  benchmarks: SpyPrint[];
  lot_marks: LotMarkPrint[];
  narration: NarrationPrint[];
  decisions: DecisionPrint[];
  outcomes: OutcomePrint[];
  exposures: ExposurePrint[];
};

export type ChronoscopeSource = 'desk_bundle' | 'chronoscope_ledger';

export type ChronoscopeDocument = {
  source: ChronoscopeSource;
  generated_at: string;
  ledger: ChronoscopeLedger;
  skipped_rows: number;
};

export type EventFigures = {
  quantity: TracedNumber | null;
  price: TracedNumber | null;
  nav: TracedNumber | null;
  cash: TracedNumber | null;
  equity: TracedNumber | null;
  buying_power: TracedNumber | null;
  open: TracedNumber | null;
  high: TracedNumber | null;
  low: TracedNumber | null;
  prev_close: TracedNumber | null;
  day_change_pct: TracedNumber | null;
  pnl: TracedNumber | null;
};

export type ChronoscopeEvent = EventFigures & {
  id: string;
  kind: ChronoscopeKind;
  at: string;
  at_ms: number;
  session_date: string;
  symbol: string | null;
  side: string | null;
  text: string | null;
  text_kind: string | null;
  ref: StoredRef | null;
  gap_reason: string | null;
};

export type BookPrint = {
  event_id: string;
  at: string;
  at_ms: number;
  session_date: string;
  nav: TracedNumber;
  cash: TracedNumber | null;
  equity: TracedNumber | null;
  buying_power: TracedNumber | null;
};

export type NavConflict = {
  session_date: string;
  snapshot: TracedNumber;
  daily: TracedNumber;
};

export type MilestoneKind =
  | 'first_trade'
  | 'high_water'
  | 'max_drawdown'
  | 'best_trade'
  | 'worst_trade';

export type Milestone = {
  kind: MilestoneKind;
  at: string;
  session_date: string;
  event_id: string;
  rows: StoredRef[];
  nav: TracedNumber | null;
  /** (trough − peak) / peak × 100, from the two cited NAV rows. Null when the peak is not positive. */
  drawdown_pct: number | null;
  peak: TracedNumber | null;
  trough: TracedNumber | null;
  realized_pnl: TracedNumber | null;
};

export type FrameCue = {
  print_index: number | null;
  book_gap: string | null;
  held: boolean;
  spy_index: number | null;
  spy_gap: string | null;
  voice_index: number | null;
  voice_held: boolean;
};

export type Timeline = {
  events: ChronoscopeEvent[];
  cues: FrameCue[];
  prints: BookPrint[];
  episodes: EpisodePrint[];
  lot_marks: LotMarkPrint[];
  daily_by_session: DailyPrint[];
  exposures: ExposurePrint[];
  spy: SpyPrint[];
  milestones: Milestone[];
  conflicts: NavConflict[];
  gap_sessions: string[];
  spy_gap_sessions: string[];
  today_index: number;
};

export type VoiceLine = {
  id: string;
  at: string;
  kind: string | null;
  text: string;
  ref: StoredRef;
  held: boolean;
};

export type PlaybackLot = {
  episode_id: string;
  symbol: string | null;
  quantity: TracedNumber | null;
  average_cost: TracedNumber | null;
  mark: TracedNumber | null;
  line: TracedNumber | null;
  stage: TracedNumber | null;
  day_change_pct: TracedNumber | null;
  mark_gap: boolean;
};

export type BookFrame = {
  event: ChronoscopeEvent;
  held: boolean;
  playhead_session: string;
  book_gap: string | null;
  spy_gap: string | null;
  nav: TracedNumber | null;
  cash: TracedNumber | null;
  equity: TracedNumber | null;
  buying_power: TracedNumber | null;
  spy: TracedNumber | null;
  voice: VoiceLine | null;
  lots: PlaybackLot[];
  departures: PlaybackLot[];
  milestones_here: Milestone[];
};

export type PlaybackState = BookFrame & {
  index: number;
  count: number;
  unit: number;
};

export function emptyFigures(): EventFigures {
  return {
    quantity: null,
    price: null,
    nav: null,
    cash: null,
    equity: null,
    buying_power: null,
    open: null,
    high: null,
    low: null,
    prev_close: null,
    day_change_pct: null,
    pnl: null,
  };
}

export function emptyLedger(): ChronoscopeLedger {
  return {
    snapshots: [],
    daily: [],
    fills: [],
    episodes: [],
    passes: [],
    lessons: [],
    benchmarks: [],
    lot_marks: [],
    narration: [],
    decisions: [],
    outcomes: [],
    exposures: [],
  };
}
