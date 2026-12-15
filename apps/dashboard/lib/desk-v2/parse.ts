import * as z from 'zod';

import type { RatchetStage } from './types';

const WireMoney = z.union([z.number(), z.string(), z.null()]).optional();
const WireBool = z.union([z.boolean(), z.null()]).optional();
const WireText = z.union([z.string(), z.null()]).optional();

const NameRow = z.object({
  symbol: z.string().optional(),
  quantity: WireMoney,
  average_cost: WireMoney,
  mark: WireMoney,
  pnl: WireMoney,
}).passthrough();

const PositionRow = z.object({
  id: z.string().optional(),
  symbol: z.string().optional(),
  status: z.string().optional(),
  quantity: WireMoney,
  average_cost: WireMoney,
  invalidation_price: WireMoney,
  closed_at: WireText,
}).passthrough();

const IntentRow = z.object({
  id: z.string().optional(),
  symbol: z.string().optional(),
  status: z.string().optional(),
  side: z.string().optional(),
  updated_at: WireText,
}).passthrough();

const FillRow = z.object({
  id: z.string().optional(),
  at: WireText,
  symbol: z.string().optional(),
  side: z.string().optional(),
  quantity: WireMoney,
  price: WireMoney,
}).passthrough();

const EarningsRow = z.object({
  lot_id: z.string().optional(),
  symbol: z.string().optional(),
  report_date: WireText,
  reported: WireBool,
}).passthrough();

const BenchmarkRow = z.object({
  symbol: z.string().optional(),
  session_date: z.string().optional(),
  close: WireMoney,
}).passthrough();

const RoutineRow = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  last_run_at: WireText,
}).passthrough();

const LotMarkRow = z.object({
  lot_id: z.string().optional(),
  symbol: z.string().optional(),
  session_date: z.string().optional(),
  close: WireMoney,
  prev_close: WireMoney,
  distance_to_stop_pct: WireMoney,
  risk_to_stop: WireMoney,
  quantity: WireMoney,
  ratchet_stage: z.string().optional(),
  line_price: WireMoney,
}).passthrough();

const RiskRow = z.object({
  lot_id: z.string().optional(),
  symbol: z.string().optional(),
  ratchet_stage: z.string().optional(),
  line_price: WireMoney,
  is_earnings_hold: WireBool,
  changed_at: WireText,
}).passthrough();

const RiskLogRow = z.object({
  lot_id: z.string().optional(),
  session_date: z.string().optional(),
  symbol: z.string().optional(),
  ratchet_stage: z.string().optional(),
  line_price: WireMoney,
}).passthrough();

const BookDayRow = z.object({
  steward: z.string().optional(),
  session_date: z.string().optional(),
  nav: WireMoney,
  cash: WireMoney,
  deployed_pct: WireMoney,
  open_risk: WireMoney,
  hwm: WireMoney,
  drawdown_pct: WireMoney,
  spy_close: WireMoney,
  as_of: WireText,
}).passthrough();

const NarrationRow = z.object({
  id: z.string().optional(),
  ts: WireText,
  steward: WireText,
  kind: z.string().optional(),
  text: z.string().optional(),
  symbol: WireText,
}).passthrough();

const TimelineRow = z.object({
  kind: z.string().optional(),
  action: z.string().optional(),
  at: WireText,
  steward: WireText,
  symbol: WireText,
  detail: z.string().optional(),
  ref_table: z.string().optional(),
  ref_id: z.union([z.string(), z.number()]).optional(),
}).passthrough();

const LetterRow = z.object({
  steward: z.string().optional(),
  session_date: z.string().optional(),
  body: z.string().optional(),
  published_at: WireText,
}).passthrough();

const Feed = z.object({
  value: z.array(z.unknown()).nullable().optional(),
  source: WireText,
  as_of: WireText,
  missing_reason: WireText,
}).passthrough();

const WatchdogRow = z.object({
  available: z.boolean().optional(),
  checked_at: WireText,
  invalidation_breaches: WireMoney,
  lots_missing_invalidation: WireMoney,
  integrity_errors: WireMoney,
  open_lots: WireMoney,
}).passthrough();

const StewardRow = z.object({
  steward: z.string().optional(),
  unit: z.string().optional(),
  trades: WireMoney,
  wins: WireMoney,
  hit_rate: WireMoney,
  expectancy: WireMoney,
}).passthrough();

const BundleSchema = z.object({
  generated_at: z.string().optional(),
  book: z.object({
    account_label: WireText,
    observed_at: WireText,
    last4: WireText,
    starting_nav: WireMoney,
    current_nav: WireMoney,
    cash: WireMoney,
    deployed: WireMoney,
    vs_start: WireMoney,
    vs_start_note: WireText,
    day_pnl: WireMoney,
    day_pnl_note: WireText,
    names: z.array(NameRow).optional(),
  }).passthrough().nullable().optional(),
  account: z.object({
    source: WireText,
    observed_at: WireText,
    total_value: WireMoney,
  }).passthrough().nullable().optional(),
  positions: z.array(PositionRow).optional(),
  intents: z.array(IntentRow).optional(),
  fill_log: z.array(FillRow).optional(),
  earnings: z.array(EarningsRow).optional(),
  benchmarks: z.array(BenchmarkRow).optional(),
  routines: z.array(RoutineRow).optional(),
  watchdog: WatchdogRow.nullable().optional(),
  scorecard: z.object({
    stewards: z.array(StewardRow).optional(),
  }).passthrough().nullable().optional(),
  orrery: z.object({
    lot_marks: Feed.optional(),
    risk_state: Feed.optional(),
    risk_log: Feed.optional(),
    book_daily: Feed.optional(),
    narration: Feed.optional(),
    timeline: Feed.optional(),
    letters: Feed.optional(),
  }).passthrough().optional(),
}).passthrough();

type FeedWire = z.infer<typeof Feed>;

export type BookName = {
  symbol: string;
  quantity: number | null;
  averageCost: number | null;
  mark: number | null;
  pnl: number | null;
};

export type PositionRecord = {
  id: string;
  symbol: string;
  status: string;
  quantity: number | null;
  averageCost: number | null;
  invalidationPrice: number | null;
  closedAt: string | null;
};

export type IntentRecord = {
  id: string;
  symbol: string;
  status: string;
  side: string | null;
  updatedAt: string | null;
};

export type FillRecord = {
  id: string;
  at: string;
  symbol: string;
  side: string;
  quantity: number | null;
  price: number | null;
};

export type EarningsRecord = {
  lotId: string;
  symbol: string;
  reportDate: string | null;
  reported: boolean | null;
};

export type BenchmarkRecord = {
  symbol: string;
  sessionDate: string;
  close: number;
};

export type RoutineRecord = {
  id: string;
  name: string;
  lastRunAt: string | null;
};

export type LotMarkRecord = {
  lotId: string;
  symbol: string;
  sessionDate: string;
  close: number | null;
  prevClose: number | null;
  distancePct: number | null;
  riskToStop: number | null;
  quantity: number | null;
  stage: RatchetStage | null;
  linePrice: number | null;
  table: string;
};

export type RiskRecord = {
  lotId: string;
  symbol: string;
  stage: RatchetStage | null;
  linePrice: number | null;
  earningsHold: boolean | null;
  changedAt: string | null;
  table: string;
};

export type RiskLogRecord = {
  lotId: string;
  sessionDate: string;
  symbol: string;
  stage: RatchetStage | null;
  linePrice: number | null;
  table: string;
};

export type BookDayRecord = {
  steward: string;
  sessionDate: string;
  nav: number | null;
  cash: number | null;
  deployedPct: number | null;
  openRisk: number | null;
  hwm: number | null;
  drawdownPct: number | null;
  spyClose: number | null;
  asOf: string | null;
  table: string;
};

export type NarrationRecord = {
  id: string;
  at: string;
  kind: string;
  text: string;
  symbol: string | null;
  table: string;
};

export type TimelineRecord = {
  kind: string;
  at: string;
  symbol: string | null;
  detail: string;
  refTable: string;
  refId: string;
  table: string;
};

export type LetterRecord = {
  steward: string;
  sessionDate: string;
  body: string;
  publishedAt: string | null;
  table: string;
};

export type WatchdogRecord = {
  checkedAt: string | null;
  breaches: number | null;
  lotsMissingLine: number | null;
  integrityErrors: number | null;
  openLots: number | null;
};

export type ScorecardRecord = {
  steward: string;
  unit: string | null;
  trades: number | null;
  wins: number | null;
  hitRate: number | null;
  expectancy: number | null;
};

export type DeskBook = {
  label: string | null;
  observedAt: string | null;
  last4: string | null;
  startingNav: number | null;
  currentNav: number | null;
  cash: number | null;
  deployed: number | null;
  vsStart: number | null;
  vsStartNote: string | null;
  dayPnl: number | null;
  dayPnlNote: string | null;
  writer: string | null;
};

export type DeskBundle = {
  generatedAt: string | null;
  book: DeskBook | null;
  names: BookName[];
  positions: PositionRecord[];
  positionsPresent: boolean;
  intents: IntentRecord[];
  fills: FillRecord[];
  earnings: EarningsRecord[];
  earningsPresent: boolean;
  benchmarks: BenchmarkRecord[];
  routines: RoutineRecord[];
  lotMarks: LotMarkRecord[];
  lotMarksPresent: boolean;
  riskState: RiskRecord[];
  riskStatePresent: boolean;
  riskLog: RiskLogRecord[];
  riskLogPresent: boolean;
  bookDaily: BookDayRecord[];
  bookDailyPresent: boolean;
  narration: NarrationRecord[];
  narrationPresent: boolean;
  timeline: TimelineRecord[];
  timelinePresent: boolean;
  letter: LetterRecord | null;
  watchdog: WatchdogRecord | null;
  scorecard: ScorecardRecord | null;
};

export type DeskParse =
  | { ok: true; bundle: DeskBundle }
  | { ok: false; reason: string };

export function finiteNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function stageOf(value: string | undefined): RatchetStage | null {
  if (value === 'none' || value === 'cost' || value === 'trail' || value === 'half_sold') return value;
  return null;
}

function textOrNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

type FeedRows = {
  present: boolean;
  rows: readonly unknown[];
  table: string | null;
};

function feedRows(feed: FeedWire | undefined): FeedRows {
  if (feed === undefined) return { present: false, rows: [], table: null };
  if (!Array.isArray(feed.value)) return { present: false, rows: [], table: textOrNull(feed.source) };
  return { present: true, rows: feed.value, table: textOrNull(feed.source) };
}

function readRows<T>(rows: readonly unknown[], rowSchema: z.ZodType<T>): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const parsed = rowSchema.safeParse(row);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

function mapNames(rows: z.infer<typeof NameRow>[]): BookName[] {
  const out: BookName[] = [];
  for (const row of rows) {
    if (row.symbol === undefined || row.symbol === '') continue;
    out.push({
      symbol: row.symbol,
      quantity: finiteNumber(row.quantity),
      averageCost: finiteNumber(row.average_cost),
      mark: finiteNumber(row.mark),
      pnl: finiteNumber(row.pnl),
    });
  }
  return out;
}

function mapBundle(wire: z.infer<typeof BundleSchema>): DeskBundle {
  const bookWire = wire.book ?? null;
  const writer = textOrNull(wire.account?.source);
  const book: DeskBook | null = bookWire === null
    ? null
    : {
      label: textOrNull(bookWire.account_label),
      observedAt: textOrNull(bookWire.observed_at),
      last4: textOrNull(bookWire.last4),
      startingNav: finiteNumber(bookWire.starting_nav),
      currentNav: finiteNumber(bookWire.current_nav),
      cash: finiteNumber(bookWire.cash),
      deployed: finiteNumber(bookWire.deployed),
      vsStart: finiteNumber(bookWire.vs_start),
      vsStartNote: textOrNull(bookWire.vs_start_note),
      dayPnl: finiteNumber(bookWire.day_pnl),
      dayPnlNote: textOrNull(bookWire.day_pnl_note),
      writer,
    };

  const marksFeed = feedRows(wire.orrery?.lot_marks);
  const riskFeed = feedRows(wire.orrery?.risk_state);
  const logFeed = feedRows(wire.orrery?.risk_log);
  const dailyFeed = feedRows(wire.orrery?.book_daily);
  const narrationFeed = feedRows(wire.orrery?.narration);
  const timelineFeed = feedRows(wire.orrery?.timeline);
  const letterFeed = feedRows(wire.orrery?.letters);

  const lotMarks: LotMarkRecord[] = [];
  for (const row of readRows(marksFeed.rows, LotMarkRow)) {
    if (row.symbol === undefined || row.lot_id === undefined || row.session_date === undefined) continue;
    lotMarks.push({
      lotId: row.lot_id,
      symbol: row.symbol,
      sessionDate: row.session_date,
      close: finiteNumber(row.close),
      prevClose: finiteNumber(row.prev_close),
      distancePct: finiteNumber(row.distance_to_stop_pct),
      riskToStop: finiteNumber(row.risk_to_stop),
      quantity: finiteNumber(row.quantity),
      stage: stageOf(row.ratchet_stage),
      linePrice: finiteNumber(row.line_price),
      table: marksFeed.table ?? 'lot_daily_marks',
    });
  }

  const riskState: RiskRecord[] = [];
  for (const row of readRows(riskFeed.rows, RiskRow)) {
    if (row.symbol === undefined || row.lot_id === undefined) continue;
    riskState.push({
      lotId: row.lot_id,
      symbol: row.symbol,
      stage: stageOf(row.ratchet_stage),
      linePrice: finiteNumber(row.line_price),
      earningsHold: row.is_earnings_hold === undefined ? null : row.is_earnings_hold,
      changedAt: textOrNull(row.changed_at),
      table: riskFeed.table ?? 'lot_risk_state',
    });
  }

  const riskLog: RiskLogRecord[] = [];
  for (const row of readRows(logFeed.rows, RiskLogRow)) {
    if (row.symbol === undefined || row.lot_id === undefined || row.session_date === undefined) continue;
    riskLog.push({
      lotId: row.lot_id,
      sessionDate: row.session_date,
      symbol: row.symbol,
      stage: stageOf(row.ratchet_stage),
      linePrice: finiteNumber(row.line_price),
      table: logFeed.table ?? 'lot_risk_state_log',
    });
  }

  const bookDaily: BookDayRecord[] = [];
  for (const row of readRows(dailyFeed.rows, BookDayRow)) {
    if (row.session_date === undefined) continue;
    bookDaily.push({
      steward: row.steward ?? '',
      sessionDate: row.session_date,
      nav: finiteNumber(row.nav),
      cash: finiteNumber(row.cash),
      deployedPct: finiteNumber(row.deployed_pct),
      openRisk: finiteNumber(row.open_risk),
      hwm: finiteNumber(row.hwm),
      drawdownPct: finiteNumber(row.drawdown_pct),
      spyClose: finiteNumber(row.spy_close),
      asOf: textOrNull(row.as_of),
      table: dailyFeed.table ?? 'book_daily_state',
    });
  }

  const narration: NarrationRecord[] = [];
  for (const row of readRows(narrationFeed.rows, NarrationRow)) {
    if (row.id === undefined || row.text === undefined || row.ts === undefined || row.ts === null) continue;
    narration.push({
      id: row.id,
      at: row.ts,
      kind: row.kind ?? '',
      text: row.text,
      symbol: textOrNull(row.symbol),
      table: narrationFeed.table ?? 'agent_narration',
    });
  }

  const timeline: TimelineRecord[] = [];
  for (const row of readRows(timelineFeed.rows, TimelineRow)) {
    if (row.at === undefined || row.at === null || row.detail === undefined) continue;
    const ref = row.ref_id === undefined ? null : String(row.ref_id);
    timeline.push({
      kind: row.kind ?? '',
      at: row.at,
      symbol: textOrNull(row.symbol),
      detail: row.detail,
      refTable: row.ref_table ?? 'v_decision_timeline',
      refId: ref ?? row.at,
      table: timelineFeed.table ?? 'v_decision_timeline',
    });
  }

  let letter: LetterRecord | null = null;
  for (const row of readRows(letterFeed.rows, LetterRow)) {
    if (row.body === undefined || row.session_date === undefined) continue;
    if (row.steward !== undefined && row.steward !== '' && row.steward !== 'quantanamo') continue;
    if (letter === null || row.session_date > letter.sessionDate) {
      letter = {
        steward: row.steward ?? '',
        sessionDate: row.session_date,
        body: row.body,
        publishedAt: textOrNull(row.published_at),
        table: letterFeed.table ?? 'daily_letter',
      };
    }
  }

  const positions: PositionRecord[] = [];
  for (const row of wire.positions ?? []) {
    if (row.id === undefined || row.symbol === undefined || row.status === undefined) continue;
    positions.push({
      id: row.id,
      symbol: row.symbol,
      status: row.status,
      quantity: finiteNumber(row.quantity),
      averageCost: finiteNumber(row.average_cost),
      invalidationPrice: finiteNumber(row.invalidation_price),
      closedAt: textOrNull(row.closed_at),
    });
  }

  const intents: IntentRecord[] = [];
  for (const row of wire.intents ?? []) {
    if (row.id === undefined || row.symbol === undefined || row.status === undefined) continue;
    intents.push({
      id: row.id,
      symbol: row.symbol,
      status: row.status,
      side: row.side ?? null,
      updatedAt: textOrNull(row.updated_at),
    });
  }

  const fills: FillRecord[] = [];
  for (const row of wire.fill_log ?? []) {
    if (row.id === undefined || row.symbol === undefined || row.at === undefined || row.at === null) continue;
    fills.push({
      id: row.id,
      at: row.at,
      symbol: row.symbol,
      side: row.side ?? '',
      quantity: finiteNumber(row.quantity),
      price: finiteNumber(row.price),
    });
  }

  const earnings: EarningsRecord[] = [];
  for (const row of wire.earnings ?? []) {
    if (row.lot_id === undefined || row.symbol === undefined) continue;
    earnings.push({
      lotId: row.lot_id,
      symbol: row.symbol,
      reportDate: textOrNull(row.report_date),
      reported: row.reported === undefined ? null : row.reported,
    });
  }

  const benchmarks: BenchmarkRecord[] = [];
  for (const row of wire.benchmarks ?? []) {
    const close = finiteNumber(row.close);
    if (row.symbol === undefined || row.session_date === undefined || close === null) continue;
    benchmarks.push({ symbol: row.symbol, sessionDate: row.session_date, close });
  }

  const routines: RoutineRecord[] = [];
  for (const row of wire.routines ?? []) {
    if (row.id === undefined || row.name === undefined) continue;
    routines.push({ id: row.id, name: row.name, lastRunAt: textOrNull(row.last_run_at) });
  }

  let watchdog: WatchdogRecord | null = null;
  if (wire.watchdog && wire.watchdog.available !== false) {
    watchdog = {
      checkedAt: textOrNull(wire.watchdog.checked_at),
      breaches: finiteNumber(wire.watchdog.invalidation_breaches),
      lotsMissingLine: finiteNumber(wire.watchdog.lots_missing_invalidation),
      integrityErrors: finiteNumber(wire.watchdog.integrity_errors),
      openLots: finiteNumber(wire.watchdog.open_lots),
    };
  }

  let scorecard: ScorecardRecord | null = null;
  for (const row of wire.scorecard?.stewards ?? []) {
    if (row.steward !== 'quantanamo') continue;
    scorecard = {
      steward: row.steward,
      unit: row.unit ?? null,
      trades: finiteNumber(row.trades),
      wins: finiteNumber(row.wins),
      hitRate: finiteNumber(row.hit_rate),
      expectancy: finiteNumber(row.expectancy),
    };
  }

  return {
    generatedAt: wire.generated_at ?? null,
    book,
    names: mapNames(bookWire?.names ?? []),
    positions,
    positionsPresent: wire.positions !== undefined,
    intents,
    fills,
    earnings,
    earningsPresent: wire.earnings !== undefined,
    benchmarks,
    routines,
    lotMarks,
    lotMarksPresent: marksFeed.present,
    riskState,
    riskStatePresent: riskFeed.present,
    riskLog,
    riskLogPresent: logFeed.present,
    bookDaily,
    bookDailyPresent: dailyFeed.present,
    narration,
    narrationPresent: narrationFeed.present,
    timeline,
    timelinePresent: timelineFeed.present,
    letter,
    watchdog,
    scorecard,
  };
}

/** Parse a `/api/desk` JSON document. Unreadable input is a failure, not an empty book. */
export function parseDeskText(text: string): DeskParse {
  let raw: ReturnType<typeof JSON.parse>;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  const parsed = BundleSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'unreadable' };
  return { ok: true, bundle: mapBundle(parsed.data) };
}
