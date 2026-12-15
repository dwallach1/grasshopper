/**
 * Turns a desk bundle or a chronoscope ledger document into stored prints.
 * Rows that cannot be read are skipped. Missing money stays absent — it is
 * never written as zero.
 */

import * as z from 'zod';

import { AGENTIC_LAST4, isAgenticAccount } from '../book-performance';
import { instantMs, sessionCloseIso, sessionOf } from './sessions';
import type {
  ChronoscopeDocument,
  ChronoscopeLedger,
  DailyLotPrint,
  DailyPrint,
  DecisionPrint,
  EpisodePrint,
  ExposurePrint,
  FillPrint,
  LessonPrint,
  LotMarkPrint,
  NarrationPrint,
  OutcomePrint,
  PassPrint,
  SnapshotPrint,
  SpyPrint,
  TracedNumber,
} from './types';
import { emptyLedger } from './types';

const SESSION = /^\d{4}-\d{2}-\d{2}$/;

const WireMoney = z.union([z.string(), z.number(), z.null()]);
const WireId = z.union([z.string(), z.number()]);

const AccountWire = z.object({
  id: WireId.optional(),
  observed_at: z.string().optional(),
  account_label: z.string().optional(),
  total_value: WireMoney.optional(),
  equity_value: WireMoney.optional(),
  cash: WireMoney.optional(),
  buying_power: WireMoney.optional(),
  source: z.string().optional(),
});

const FillWire = z.object({
  id: WireId.optional(),
  trade_intent_id: WireId.nullable().optional(),
  symbol: z.string().nullable().optional(),
  side: z.string().nullable().optional(),
  quantity: WireMoney.optional(),
  price: WireMoney.optional(),
  executed_at: z.string().optional(),
});

const IntentWire = z.object({
  id: WireId.optional(),
  account_key: z.string().nullable().optional(),
  symbol: z.string().nullable().optional(),
  side: z.string().nullable().optional(),
});

const EpisodeWire = z.object({
  id: WireId.optional(),
  account_key: z.string().nullable().optional(),
  symbol: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  quantity: WireMoney.optional(),
  average_cost: WireMoney.optional(),
  opened_at: z.string().nullable().optional(),
  closed_at: z.string().nullable().optional(),
  invalidation_price: WireMoney.optional(),
});

const LessonWire = z.object({
  id: WireId.optional(),
  lesson_type: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  created_at: z.string().optional(),
});

const SpyWire = z.object({
  symbol: z.string().optional(),
  session_date: z.string().optional(),
  close: WireMoney.optional(),
  fetched_at: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
});

const ExposureWire = z.object({
  id: WireId.optional(),
  symbol: z.string().optional(),
  quantity: WireMoney.optional(),
  average_buy_price: WireMoney.optional(),
  last_price: WireMoney.optional(),
  observed_at: z.string().optional(),
  account_last4: z.string().nullable().optional(),
});

const LotWire = z.object({
  id: WireId.optional(),
  lot_id: WireId.nullable().optional(),
  position_episode_id: WireId.nullable().optional(),
  symbol: z.string().nullable().optional(),
  session_date: z.string().optional(),
  open: WireMoney.optional(),
  high: WireMoney.optional(),
  low: WireMoney.optional(),
  close: WireMoney.optional(),
  prev_close: WireMoney.optional(),
  day_change_pct: WireMoney.optional(),
  fetched_at: z.string().nullable().optional(),
});

const NarrationWire = z.object({
  id: WireId.optional(),
  steward: z.string().nullable().optional(),
  at: z.string().optional(),
  kind: z.string().nullable().optional(),
  text: z.string().nullable().optional(),
});

const DecisionWire = z.object({
  id: WireId.optional(),
  steward: z.string().nullable().optional(),
  at: z.string().optional(),
  symbol: z.string().nullable().optional(),
  action: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  candidate_id: WireId.nullable().optional(),
});

const CandidateWire = z.object({
  id: WireId.optional(),
  steward: z.string().nullable().optional(),
  venue: z.string().nullable().optional(),
  decided_at: z.string().optional(),
  decision: z.string().nullable().optional(),
  instrument: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
});

const OpenLotWire = z.object({
  id: WireId.optional(),
  symbol: z.string().optional(),
  qty: WireMoney.optional(),
  quantity: WireMoney.optional(),
  mark: WireMoney.optional(),
  line: WireMoney.optional(),
  stage: WireMoney.optional(),
});

const DailyWire = z.object({
  id: WireId.optional(),
  steward: z.string().nullable().optional(),
  session_date: z.string().optional(),
  nav: WireMoney.optional(),
  cash: WireMoney.optional(),
  deployed_pct: WireMoney.optional(),
  hwm: WireMoney.optional(),
  drawdown_pct: WireMoney.optional(),
  realized_pnl_day: WireMoney.optional(),
  spy_close: WireMoney.optional(),
  open_lots: z.array(OpenLotWire).optional(),
});

const OutcomeWire = z.object({
  id: WireId.optional(),
  steward: z.string().nullable().optional(),
  venue: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  instrument: z.string().nullable().optional(),
  closed_at: z.string().optional(),
  realized_pnl: WireMoney.optional(),
});

const DocumentSchema = z.object({
  kind: z.string().optional(),
  generated_at: z.string(),
  account_snapshots: z.array(AccountWire).optional(),
  snapshots: z.array(AccountWire).optional(),
  accountLatest: z.array(AccountWire).optional(),
  account: z.union([AccountWire, z.null()]).optional(),
  account_first: z.union([AccountWire, z.null()]).optional(),
  accountFirst: z.union([AccountWire, z.array(AccountWire), z.null()]).optional(),
  broker_fills: z.array(FillWire).optional(),
  fills: z.array(FillWire).optional(),
  trade_intents: z.array(IntentWire).optional(),
  intents: z.array(IntentWire).optional(),
  position_episodes: z.array(EpisodeWire).optional(),
  positions: z.array(EpisodeWire).optional(),
  research_lessons: z.array(LessonWire).optional(),
  lessons: z.array(LessonWire).optional(),
  benchmark_closes: z.array(SpyWire).optional(),
  benchmarks: z.array(SpyWire).optional(),
  portfolio_exposure: z.array(ExposureWire).optional(),
  exposures: z.array(ExposureWire).optional(),
  lot_daily_marks: z.array(LotWire).optional(),
  agent_narration: z.array(NarrationWire).optional(),
  decision_timeline: z.array(DecisionWire).optional(),
  decision_candidates: z.array(CandidateWire).optional(),
  book_daily_state: z.array(DailyWire).optional(),
  trade_outcomes: z.array(OutcomeWire).optional(),
});

type DocumentWire = z.infer<typeof DocumentSchema>;
type AccountRow = z.infer<typeof AccountWire>;
type FillRow = z.infer<typeof FillWire>;
type IntentRow = z.infer<typeof IntentWire>;

type SkipCount = { skipped_rows: number };

function skip(stats: SkipCount): null {
  stats.skipped_rows += 1;
  return null;
}

function finiteNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function isoAt(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function textId(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text;
}

function symbolOf(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = value.trim().toUpperCase();
  if (!text) return null;
  return text;
}

function sessionDate(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value.slice(0, 10);
  if (!SESSION.test(date)) return null;
  return date;
}

function quantanamo(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim() === '') return true;
  return value.trim().toLowerCase() === 'quantanamo';
}

function equityVenue(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim() === '') return true;
  return value.trim().toLowerCase() === 'equity';
}

function usdUnit(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim() === '') return true;
  return value.trim().toUpperCase() === 'USD';
}

function agenticKey(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim() === '') return true;
  return /agentic|7638/i.test(value);
}

function trace(value: number, table: string, rowId: string, column: string, observedAt: string): TracedNumber {
  return { value, ref: { table, row_id: rowId, column, observed_at: observedAt } };
}

function rowsOf<T>(value: T[] | undefined): T[] {
  return value ?? [];
}

function uniqueById<T extends { row_id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.row_id)) continue;
    seen.add(row.row_id);
    out.push(row);
  }
  return out;
}

function mapSnapshot(row: AccountRow, stats: SkipCount): SnapshotPrint | null {
  const at = isoAt(row.observed_at);
  const label = row.account_label?.trim() ?? '';
  if (!at || !label || !isAgenticAccount(label)) return skip(stats);
  const nav = finiteNumber(row.total_value);
  const cash = finiteNumber(row.cash);
  const equity = finiteNumber(row.equity_value);
  const buyingPower = finiteNumber(row.buying_power);
  if (nav === null || cash === null || equity === null || buyingPower === null) return skip(stats);
  const atMs = instantMs(at);
  if (atMs === null) return skip(stats);
  const rowId = textId(row.id) ?? `${at}|${label}`;
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    account_label: label,
    nav: trace(nav, 'account_snapshots', rowId, 'total_value', at),
    cash: trace(cash, 'account_snapshots', rowId, 'cash', at),
    equity: trace(equity, 'account_snapshots', rowId, 'equity_value', at),
    buying_power: trace(buyingPower, 'account_snapshots', rowId, 'buying_power', at),
  };
}

function dedupeSnapshots(rows: SnapshotPrint[]): SnapshotPrint[] {
  const byInstant = new Map<string, SnapshotPrint>();
  for (const row of rows) {
    const key = `${row.at}|${row.account_label}`;
    const prior = byInstant.get(key);
    if (!prior || (prior.row_id.includes('T') && !row.row_id.includes('T'))) byInstant.set(key, row);
  }
  return [...byInstant.values()].sort((a, b) => a.at_ms - b.at_ms || a.row_id.localeCompare(b.row_id));
}

function mapFill(row: FillRow, intents: Map<string, IntentRow>, stats: SkipCount): FillPrint | null {
  const at = isoAt(row.executed_at);
  const quantity = finiteNumber(row.quantity);
  const price = finiteNumber(row.price);
  const rowId = textId(row.id);
  const atMs = at ? instantMs(at) : null;
  if (!at || atMs === null || quantity === null || price === null || !rowId) return skip(stats);
  const intentId = textId(row.trade_intent_id);
  const intent = intentId ? intents.get(intentId) : undefined;
  if (intent && !agenticKey(intent.account_key)) return skip(stats);
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    symbol: symbolOf(row.symbol) ?? symbolOf(intent?.symbol),
    side: row.side?.trim().toLowerCase() || intent?.side?.trim().toLowerCase() || null,
    quantity: trace(quantity, 'broker_fills', rowId, 'quantity', at),
    price: trace(price, 'broker_fills', rowId, 'price', at),
  };
}

function mapEpisode(row: z.infer<typeof EpisodeWire>, stats: SkipCount): EpisodePrint | null {
  if (!agenticKey(row.account_key)) return skip(stats);
  const rowId = textId(row.id);
  const opened = isoAt(row.opened_at);
  const closed = isoAt(row.closed_at);
  if (!rowId || (!opened && !closed)) return skip(stats);
  const observed = opened ?? closed ?? '';
  const quantity = finiteNumber(row.quantity);
  const average = finiteNumber(row.average_cost);
  const line = finiteNumber(row.invalidation_price);
  return {
    row_id: rowId,
    symbol: symbolOf(row.symbol),
    status: row.status?.trim() || 'open',
    quantity: quantity === null ? null : trace(quantity, 'position_episodes', rowId, 'quantity', observed),
    average_cost: average === null ? null : trace(average, 'position_episodes', rowId, 'average_cost', observed),
    line: line === null ? null : trace(line, 'position_episodes', rowId, 'invalidation_price', observed),
    opened_at: opened,
    opened_ms: opened ? instantMs(opened) : null,
    closed_at: closed,
    closed_ms: closed ? instantMs(closed) : null,
  };
}

function mapLesson(row: z.infer<typeof LessonWire>, stats: SkipCount): LessonPrint | null {
  const at = isoAt(row.created_at);
  const rowId = textId(row.id);
  const summary = row.summary?.trim() ?? '';
  const atMs = at ? instantMs(at) : null;
  if (!at || atMs === null || !rowId || !summary) return skip(stats);
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    lesson_type: row.lesson_type?.trim() || null,
    summary,
  };
}

function mapSpy(row: z.infer<typeof SpyWire>, stats: SkipCount): SpyPrint | null {
  const session = sessionDate(row.session_date);
  const close = finiteNumber(row.close);
  const symbol = symbolOf(row.symbol);
  if (!session || symbol !== 'SPY' || close === null || !(close > 0)) return skip(stats);
  const at = sessionCloseIso(session);
  const atMs = instantMs(at);
  if (atMs === null) return skip(stats);
  const observed = isoAt(row.fetched_at) ?? at;
  const rowId = `SPY:${session}`;
  return {
    row_id: rowId,
    session_date: session,
    at,
    at_ms: atMs,
    close: trace(close, 'benchmark_closes', rowId, 'close', observed),
    table: 'benchmark_closes',
  };
}

function mapExposure(row: z.infer<typeof ExposureWire>, stats: SkipCount): ExposurePrint | null {
  const at = isoAt(row.observed_at);
  const symbol = symbolOf(row.symbol);
  const atMs = at ? instantMs(at) : null;
  const last4 = row.account_last4?.trim() ?? '';
  if (!at || atMs === null || !symbol) return skip(stats);
  if (last4 && last4 !== AGENTIC_LAST4) return skip(stats);
  const rowId = textId(row.id) ?? `${at}|${symbol}|${last4 || AGENTIC_LAST4}`;
  const quantity = finiteNumber(row.quantity);
  const average = finiteNumber(row.average_buy_price);
  const mark = finiteNumber(row.last_price);
  return {
    row_id: rowId,
    symbol,
    session_date: sessionOf(at),
    at,
    at_ms: atMs,
    quantity: quantity === null ? null : trace(quantity, 'portfolio_exposure', rowId, 'quantity', at),
    average_cost: average === null ? null : trace(average, 'portfolio_exposure', rowId, 'average_buy_price', at),
    mark: mark === null ? null : trace(mark, 'portfolio_exposure', rowId, 'last_price', at),
  };
}

function mapLot(row: z.infer<typeof LotWire>, stats: SkipCount): LotMarkPrint | null {
  const session = sessionDate(row.session_date);
  if (!session) return skip(stats);
  const episodeId = textId(row.position_episode_id) ?? textId(row.lot_id);
  const rowId = textId(row.id) ?? `${episodeId ?? symbolOf(row.symbol) ?? 'lot'}:${session}`;
  const at = sessionCloseIso(session);
  const atMs = instantMs(at);
  if (atMs === null) return skip(stats);
  const observed = isoAt(row.fetched_at) ?? at;
  const figure = (value: string | number | null | undefined, column: string): TracedNumber | null => {
    const parsed = finiteNumber(value);
    if (parsed === null) return null;
    return trace(parsed, 'lot_daily_marks', rowId, column, observed);
  };
  const close = figure(row.close, 'close');
  const open = figure(row.open, 'open');
  const high = figure(row.high, 'high');
  const low = figure(row.low, 'low');
  const prev = figure(row.prev_close, 'prev_close');
  const change = figure(row.day_change_pct, 'day_change_pct');
  if (!close && !open && !high && !low && !prev && !change) return skip(stats);
  return {
    row_id: rowId,
    episode_id: episodeId,
    symbol: symbolOf(row.symbol),
    session_date: session,
    at,
    at_ms: atMs,
    open,
    high,
    low,
    close,
    prev_close: prev,
    day_change_pct: change,
  };
}

function mapNarration(row: z.infer<typeof NarrationWire>, stats: SkipCount): NarrationPrint | null {
  if (!quantanamo(row.steward)) return skip(stats);
  const at = isoAt(row.at);
  const rowId = textId(row.id);
  const text = row.text?.trim() ?? '';
  const atMs = at ? instantMs(at) : null;
  if (!at || atMs === null || !rowId || !text) return skip(stats);
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    kind: row.kind?.trim() || null,
    text,
  };
}

function mapDecision(row: z.infer<typeof DecisionWire>, stats: SkipCount): DecisionPrint | null {
  if (!quantanamo(row.steward)) return skip(stats);
  const at = isoAt(row.at);
  const rowId = textId(row.id);
  const action = row.action?.trim().toLowerCase() ?? '';
  const atMs = at ? instantMs(at) : null;
  if (!at || atMs === null || !rowId || !action) return skip(stats);
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    symbol: symbolOf(row.symbol),
    action,
    reason: row.reason?.trim() || null,
    candidate_id: textId(row.candidate_id),
    table: 'decision_timeline',
  };
}

function mapCandidate(row: z.infer<typeof CandidateWire>, stats: SkipCount): DecisionPrint | null {
  if (!quantanamo(row.steward) || !equityVenue(row.venue)) return skip(stats);
  const at = isoAt(row.decided_at);
  const rowId = textId(row.id);
  const decision = row.decision?.trim().toLowerCase() ?? '';
  const atMs = at ? instantMs(at) : null;
  if (!at || atMs === null || !rowId || (decision !== 'skip' && decision !== 'enter')) return skip(stats);
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    symbol: symbolOf(row.instrument),
    action: decision === 'skip' ? 'pass' : 'enter',
    reason: row.reason?.trim() || null,
    candidate_id: rowId,
    table: 'decision_candidates',
  };
}

function mapDailyLot(
  row: z.infer<typeof OpenLotWire>,
  parentId: string,
  session: string,
  observed: string,
): DailyLotPrint | null {
  const symbol = symbolOf(row.symbol);
  if (!symbol) return null;
  const rowId = textId(row.id) ?? `${parentId}:${symbol}`;
  const quantity = finiteNumber(row.qty ?? row.quantity);
  const mark = finiteNumber(row.mark);
  const line = finiteNumber(row.line);
  const stage = finiteNumber(row.stage);
  return {
    session_date: session,
    episode_id: textId(row.id),
    symbol,
    quantity: quantity === null ? null : trace(quantity, 'book_daily_state', rowId, 'qty', observed),
    mark: mark === null ? null : trace(mark, 'book_daily_state', rowId, 'mark', observed),
    line: line === null ? null : trace(line, 'book_daily_state', rowId, 'line', observed),
    stage: stage === null ? null : trace(stage, 'book_daily_state', rowId, 'stage', observed),
  };
}

function mapDaily(row: z.infer<typeof DailyWire>, stats: SkipCount): DailyPrint | null {
  if (!quantanamo(row.steward)) return skip(stats);
  const session = sessionDate(row.session_date);
  const nav = finiteNumber(row.nav);
  if (!session || nav === null) return skip(stats);
  const at = sessionCloseIso(session);
  const atMs = instantMs(at);
  if (atMs === null) return skip(stats);
  const steward = row.steward?.trim() || 'quantanamo';
  const rowId = textId(row.id) ?? `${steward}:${session}`;
  const cash = finiteNumber(row.cash);
  const deployed = finiteNumber(row.deployed_pct);
  const hwm = finiteNumber(row.hwm);
  const drawdown = finiteNumber(row.drawdown_pct);
  const realized = finiteNumber(row.realized_pnl_day);
  const spy = finiteNumber(row.spy_close);
  const lots: DailyLotPrint[] = [];
  for (const lot of row.open_lots ?? []) {
    const mapped = mapDailyLot(lot, rowId, session, at);
    if (mapped) lots.push(mapped);
  }
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: session,
    steward,
    nav: trace(nav, 'book_daily_state', rowId, 'nav', at),
    cash: cash === null ? null : trace(cash, 'book_daily_state', rowId, 'cash', at),
    deployed_pct: deployed === null ? null : trace(deployed, 'book_daily_state', rowId, 'deployed_pct', at),
    hwm: hwm === null ? null : trace(hwm, 'book_daily_state', rowId, 'hwm', at),
    drawdown_pct: drawdown === null ? null : trace(drawdown, 'book_daily_state', rowId, 'drawdown_pct', at),
    realized_pnl_day: realized === null ? null : trace(realized, 'book_daily_state', rowId, 'realized_pnl_day', at),
    spy: spy === null || !(spy > 0) ? null : trace(spy, 'book_daily_state', rowId, 'spy_close', at),
    lots,
  };
}

function mapOutcome(row: z.infer<typeof OutcomeWire>, stats: SkipCount): OutcomePrint | null {
  if (!quantanamo(row.steward) || !equityVenue(row.venue) || !usdUnit(row.unit)) return skip(stats);
  const at = isoAt(row.closed_at);
  const rowId = textId(row.id);
  const pnl = finiteNumber(row.realized_pnl);
  const atMs = at ? instantMs(at) : null;
  if (!at || atMs === null || !rowId || pnl === null) return skip(stats);
  return {
    row_id: rowId,
    at,
    at_ms: atMs,
    session_date: sessionOf(at),
    symbol: symbolOf(row.instrument),
    realized_pnl: trace(pnl, 'trade_outcomes', rowId, 'realized_pnl', at),
  };
}

function accountRows(data: DocumentWire): AccountRow[] {
  const rows = [
    ...rowsOf(data.account_snapshots),
    ...rowsOf(data.snapshots),
    ...rowsOf(data.accountLatest),
  ];
  if (data.account) rows.push(data.account);
  if (data.account_first) rows.push(data.account_first);
  const first = data.accountFirst;
  if (Array.isArray(first)) rows.push(...first);
  else if (first) rows.push(first);
  return rows;
}

function intentMap(rows: IntentRow[]): Map<string, IntentRow> {
  const intents = new Map<string, IntentRow>();
  for (const row of rows) {
    const id = textId(row.id);
    if (id) intents.set(id, row);
  }
  return intents;
}

function compile(data: DocumentWire): ChronoscopeDocument {
  const generated = isoAt(data.generated_at);
  if (!generated) throw new Error('Chronoscope document generated_at is not a timestamp');
  const stats: SkipCount = { skipped_rows: 0 };
  const ledger: ChronoscopeLedger = emptyLedger();
  const snapshots: SnapshotPrint[] = [];
  for (const row of accountRows(data)) {
    const mapped = mapSnapshot(row, stats);
    if (mapped) snapshots.push(mapped);
  }
  ledger.snapshots = dedupeSnapshots(snapshots);

  const intents = intentMap([...rowsOf(data.trade_intents), ...rowsOf(data.intents)]);
  for (const row of [...rowsOf(data.broker_fills), ...rowsOf(data.fills)]) {
    const mapped = mapFill(row, intents, stats);
    if (mapped) ledger.fills.push(mapped);
  }
  for (const row of [...rowsOf(data.position_episodes), ...rowsOf(data.positions)]) {
    const mapped = mapEpisode(row, stats);
    if (mapped) ledger.episodes.push(mapped);
  }
  for (const row of [...rowsOf(data.research_lessons), ...rowsOf(data.lessons)]) {
    const mapped = mapLesson(row, stats);
    if (mapped) ledger.lessons.push(mapped);
  }
  for (const row of [...rowsOf(data.benchmark_closes), ...rowsOf(data.benchmarks)]) {
    const mapped = mapSpy(row, stats);
    if (mapped) ledger.benchmarks.push(mapped);
  }
  for (const row of [...rowsOf(data.portfolio_exposure), ...rowsOf(data.exposures)]) {
    const mapped = mapExposure(row, stats);
    if (mapped) ledger.exposures.push(mapped);
  }
  for (const row of rowsOf(data.lot_daily_marks)) {
    const mapped = mapLot(row, stats);
    if (mapped) ledger.lot_marks.push(mapped);
  }
  for (const row of rowsOf(data.agent_narration)) {
    const mapped = mapNarration(row, stats);
    if (mapped) ledger.narration.push(mapped);
  }
  for (const row of rowsOf(data.decision_timeline)) {
    const mapped = mapDecision(row, stats);
    if (mapped) ledger.decisions.push(mapped);
  }
  const linked = new Set(ledger.decisions.flatMap((row) => (row.candidate_id ? [row.candidate_id] : [])));
  for (const row of rowsOf(data.decision_candidates)) {
    const mapped = mapCandidate(row, stats);
    if (!mapped || linked.has(mapped.row_id)) continue;
    if (mapped.action === 'pass') {
      const pass: PassPrint = {
        row_id: mapped.row_id,
        at: mapped.at,
        at_ms: mapped.at_ms,
        session_date: mapped.session_date,
        symbol: mapped.symbol,
        reason: mapped.reason,
        table: mapped.table,
      };
      ledger.passes.push(pass);
    } else {
      ledger.decisions.push(mapped);
    }
  }
  for (const row of rowsOf(data.book_daily_state)) {
    const mapped = mapDaily(row, stats);
    if (mapped) ledger.daily.push(mapped);
  }
  for (const row of rowsOf(data.trade_outcomes)) {
    const mapped = mapOutcome(row, stats);
    if (mapped) ledger.outcomes.push(mapped);
  }
  ledger.fills = uniqueById(ledger.fills);
  ledger.episodes = uniqueById(ledger.episodes);
  ledger.lessons = uniqueById(ledger.lessons);
  ledger.benchmarks = uniqueById(ledger.benchmarks);
  ledger.exposures = uniqueById(ledger.exposures);
  ledger.lot_marks = uniqueById(ledger.lot_marks);
  ledger.narration = uniqueById(ledger.narration);
  ledger.decisions = uniqueById(ledger.decisions);
  ledger.passes = uniqueById(ledger.passes);
  ledger.daily = uniqueById(ledger.daily);
  ledger.outcomes = uniqueById(ledger.outcomes);

  const source = data.kind === 'chronoscope_ledger' ? 'chronoscope_ledger' : 'desk_bundle';
  return { source, generated_at: generated, ledger, skipped_rows: stats.skipped_rows };
}

export function parseChronoscopeDocument(text: string): ChronoscopeDocument {
  const trimmed = text.trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) {
    throw new Error('Chronoscope document is not JSON');
  }
  try {
    // SAFETY: JSON.parse yields the wire document; DocumentSchema rejects it before any field is copied onto a print.
    const wire = JSON.parse(trimmed) as unknown;
    const parsed = DocumentSchema.safeParse(wire);
    if (!parsed.success) throw new Error('Chronoscope document failed schema checks');
    return compile(parsed.data);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Chronoscope document')) throw error;
    throw new Error('Chronoscope document is not JSON');
  }
}
