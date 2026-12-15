/**
 * Reads the desk bundle into the lines the shell shows.
 * A missing series stays missing. Rules (8 sockets, 60–80, 90) are labels, not measurements.
 */

import { usEquitySession } from '@quantanamo/contracts/market-calendar';
import {
  storedNumber,
  type AgentNarrationRow,
  type BookDay,
  type DailyLetter,
  type DecisionTimelineRow,
  type LotDayMark,
  type LotRiskChange,
  type LotRiskState,
  type NarrationKind,
  type OrreryBundle,
  type RatchetStage,
  type SessionMark,
} from '@quantanamo/contracts/orrery';
import { z } from 'zod';

import {
  buildTimeline,
  parseChronoscopeDocument,
  type ChronoscopeDocument,
  type Timeline,
} from '../../../lib/chronoscope';
import type { DeskPayload, EquityEarningsRow, IntentRow, LessonRow, PositionRow, ThesisRow } from '../../../lib/ledger-types';
import { DEPLOYMENT_RULE } from '../../design/tokens';
import { signedPctPoints, signedUsd, usd } from './format';

const SETTLED_INTENT = new Set([
  'filled',
  'partially_filled',
  'cancelled',
  'canceled',
  'rejected',
  'expired',
  'failed',
  'done',
  'closed',
]);

const LotBag = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  symbol: z.string().optional(),
  qty: z.union([z.string(), z.number()]).optional(),
  quantity: z.union([z.string(), z.number()]).optional(),
  mark: z.union([z.string(), z.number()]).optional(),
  line: z.union([z.string(), z.number()]).optional(),
  stage: z.union([z.string(), z.number()]).optional(),
});

export type PendingOrder = {
  id: string;
  symbol: string;
  side: string;
  quantity: number | null;
  status: string;
};

export type NearLot = {
  lotId: string;
  symbol: string;
  distancePct: number;
  sessionDate: string;
};

export type EarningsSeat = {
  symbol: string;
  reportDate: string | null;
  reportTiming: 'am' | 'pm' | null;
  seatIndex: number | null;
};

export type OpenBreach = {
  lotId: string;
  symbol: string;
  asOf: string | null;
};

export type OpenLot = {
  id: string;
  symbol: string;
};

export type IslandFacts = {
  orders: readonly PendingOrder[];
  lots: readonly NearLot[];
  breaches: readonly OpenBreach[];
  earnings: readonly EarningsSeat[];
  bookNav: number | null;
  bookPnl: number | null;
  bookAsOf: string | null;
  bookSource: string | null;
  bookRow: string | null;
  marksMissing: string | null;
};

export type IslandTone = 'alert' | 'order' | 'hold' | 'idle' | 'missing';

export type IslandLine = {
  id: string;
  tone: IslandTone;
  text: string;
  source: string | null;
  asOf: string | null;
  row: string | null;
  href: string | null;
};

export type Proof = {
  label: string;
  valueText: string;
  table: string | null;
  row: string | null;
  asOf: string | null;
  missing: string | null;
};

export type SocketFill = {
  lotId: string;
  symbol: string;
  stage: RatchetStage;
  earnings: boolean;
  seat: number | null;
};

export type DialModel = {
  deployed: number | null;
  deployedAsOf: string | null;
  deployedRow: string | null;
  openRisk: number | null;
  nav: number | null;
  riskRatioPct: number | null;
  sockets: readonly (SocketFill | null)[];
  seats: readonly (SocketFill | null)[];
  overflow: readonly SocketFill[];
  missingRisk: string | null;
  missingBook: string | null;
};

export type PassVerdict = 'save' | 'miss';

export type PassView = {
  id: string;
  symbol: string | null;
  at: string;
  reason: string | null;
  horizon: number | null;
  later: number | null;
  laterSessions: 1 | 5 | 20 | null;
  verdict: PassVerdict | null;
  movePct: number | null;
  source: string;
};

export type PassTally = {
  month: string;
  saves: number;
  misses: number;
  unclassified: number;
  netMovePct: number | null;
  rows: readonly PassView[];
};

export type LotStory = {
  lotId: string;
  symbol: string;
  marks: readonly LotDayMark[];
  risk: LotRiskState | null;
  log: readonly LotRiskChange[];
  events: readonly DecisionTimelineRow[];
  notes: readonly AgentNarrationRow[];
  missingMarks: string | null;
};

export type StoredHit = {
  id: string;
  kind: 'narration' | 'letter' | 'timeline' | 'lesson' | 'thesis' | 'symbol';
  title: string;
  text: string;
  href: string;
  source: string;
  asOf: string | null;
};

export type LetterFigure = {
  key: string;
  label: string;
  value: number | null;
  format: 'usd' | 'pct';
};

export type ReplayReady = {
  document: ChronoscopeDocument;
  timeline: Timeline;
};

export type PaneId = 'home' | 'letter' | 'passes' | 'chronoscope' | 'settings' | 'lot';

const LETTER_KEYS: readonly { key: string; label: string; format: 'usd' | 'pct' }[] = [
  { key: 'nav', label: 'NAV', format: 'usd' },
  { key: 'cash', label: 'Cash', format: 'usd' },
  { key: 'deployed_pct', label: 'Deployed', format: 'pct' },
  { key: 'drawdown_pct', label: 'Drawdown', format: 'pct' },
  { key: 'realized_pnl_day', label: 'Day P/L', format: 'usd' },
  { key: 'open_risk', label: 'Open risk', format: 'usd' },
  { key: 'spy_close', label: 'SPY', format: 'usd' },
];

export function paneFromPath(path: string): PaneId {
  if (path.startsWith('/lot/')) return 'lot';
  if (path === '/letter' || path.startsWith('/letter/')) return 'letter';
  if (path === '/passes' || path.startsWith('/passes/')) return 'passes';
  if (path === '/chronoscope' || path.startsWith('/chronoscope/')) return 'chronoscope';
  if (path === '/settings' || path.startsWith('/settings/')) return 'settings';
  return 'home';
}

export function lotIdFromPath(path: string): string | null {
  if (!path.startsWith('/lot/')) return null;
  const id = decodeURIComponent(path.slice('/lot/'.length).split('/')[0] ?? '');
  return id || null;
}

export function narrationGlyph(kind: NarrationKind): string {
  switch (kind) {
    case 'hypothesis':
      return '△';
    case 'decision':
    case 'fill':
      return '○';
    case 'mistake':
    case 'blocker':
      return '✕';
    case 'test_result':
      return '✓';
    case 'observation':
    case 'thought':
    case 'lesson':
    case 'alert':
      return '◇';
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

export function latestBook(days: readonly BookDay[] | null): BookDay | null {
  if (days === null || days.length === 0) return null;
  let best: BookDay | null = null;
  for (const day of days) {
    if (day.steward !== 'quantanamo' && day.steward !== '') continue;
    if (best === null || day.session_date > best.session_date) best = day;
  }
  return best ?? days[0] ?? null;
}

export function latestMarks(marks: readonly LotDayMark[] | null): LotDayMark[] {
  if (marks === null) return [];
  const byLot = new Map<string, LotDayMark>();
  for (const mark of marks) {
    const prev = byLot.get(mark.lot_id);
    if (prev === undefined || mark.session_date > prev.session_date) byLot.set(mark.lot_id, mark);
  }
  return [...byLot.values()];
}

export function openLots(positions: readonly PositionRow[]): OpenLot[] {
  const rows: OpenLot[] = [];
  for (const row of positions) {
    if (row.closed_at !== null) continue;
    if (row.status.trim().toLowerCase() !== 'open') continue;
    const symbol = row.symbol.trim();
    if (!symbol) continue;
    rows.push({ id: row.id, symbol });
  }
  rows.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.id.localeCompare(b.id));
  return rows;
}

export function islandFacts(desk: DeskPayload): IslandFacts {
  const orrery = desk.orrery;
  const book = latestBook(orrery?.book_daily.value ?? null);
  const open = openLots(desk.positions);
  const openIds = new Set(open.map((lot) => lot.id));
  const marks = latestMarks(orrery?.lot_marks.value ?? null);
  const lots: NearLot[] = [];
  for (const mark of marks) {
    if (!openIds.has(mark.lot_id) || mark.distance_to_stop_pct === null) continue;
    lots.push({
      lotId: mark.lot_id,
      symbol: mark.symbol,
      distancePct: mark.distance_to_stop_pct,
      sessionDate: mark.session_date,
    });
  }
  const risk = (orrery?.risk_state.value ?? []).filter((row) => openIds.has(row.lot_id));
  const seatBySymbol = new Map<string, number | null>();
  for (const row of risk) {
    if (row.is_earnings_hold !== true) continue;
    seatBySymbol.set(row.symbol, row.seat_index);
  }
  return {
    orders: pendingOrders(desk.intents),
    lots,
    breaches: openBreaches(desk, openIds),
    earnings: earningsToday(desk.earnings ?? [], seatBySymbol),
    bookNav: book?.nav ?? desk.book.current_nav,
    bookPnl: book?.realized_pnl_day ?? desk.book.day_pnl,
    bookAsOf: book?.as_of ?? desk.book.observed_at,
    bookSource: book ? 'book_daily_state' : (desk.book.observed_at ? 'account_snapshots' : null),
    bookRow: book ? `${book.steward}:${book.session_date}` : null,
    marksMissing: orrery?.lot_marks.missing_reason ?? (orrery ? null : 'not_stored'),
  };
}

export function islandLine(facts: IslandFacts, nowMs: number | null): IslandLine {
  const breach = facts.breaches[0];
  if (breach) {
    return {
      id: `breach:${breach.lotId}`,
      tone: 'alert',
      text: `${breach.symbol} through the line`,
      source: 'v_invalidation_breaches',
      asOf: breach.asOf,
      row: breach.lotId,
      href: `/lot/${breach.lotId}`,
    };
  }
  const order = facts.orders[0];
  if (order) {
    const size = order.quantity === null ? '' : `${countLabel(order.quantity)} `;
    return {
      id: `order:${order.id}`,
      tone: 'order',
      text: `Order pending: ${order.side} ${size}${order.symbol}`,
      source: 'trade_intents',
      asOf: null,
      row: order.id,
      href: null,
    };
  }
  const near = tightest(facts.lots.filter((lot) => lot.distancePct > 0 && lot.distancePct <= DEPLOYMENT_RULE.nearLinePct));
  if (near) {
    return {
      id: `near:${near.lotId}`,
      tone: 'hold',
      text: `${near.symbol} ${signedPctPoints(near.distancePct)} from line`,
      source: 'lot_daily_marks',
      asOf: near.sessionDate,
      row: near.lotId,
      href: `/lot/${near.lotId}`,
    };
  }
  const earning = facts.earnings[0];
  if (nowMs !== null && earning && earningOnDay(earning, nowMs)) {
    const timing = earning.reportTiming ? ` · ${earning.reportTiming}` : '';
    const seat = earning.seatIndex === null
      ? ''
      : ` · hold seat ${String(earning.seatIndex)} of ${String(DEPLOYMENT_RULE.earningsSeats)}`;
    return {
      id: `earn:${earning.symbol}`,
      tone: 'hold',
      text: `${earning.symbol} earnings today${timing}${seat}`,
      source: 'equity_implied_moves',
      asOf: earning.reportDate,
      row: earning.symbol,
      href: null,
    };
  }
  const closest = tightest(facts.lots.filter((lot) => lot.distancePct > 0));
  if (closest) {
    return {
      id: `closest:${closest.lotId}`,
      tone: 'idle',
      text: `Closest ${closest.symbol} ${signedPctPoints(closest.distancePct)} from line`,
      source: 'lot_daily_marks',
      asOf: closest.sessionDate,
      row: closest.lotId,
      href: `/lot/${closest.lotId}`,
    };
  }
  if (nowMs !== null) {
    const session = usEquitySession(nowMs);
    if (session.status !== 'open') {
      const next = nextOpenLabel(nowMs);
      return {
        id: 'session',
        tone: 'idle',
        text: next ? `Market closed · next open ${next}` : 'Market closed',
        source: 'us_equity_market_calendar',
        asOf: session.date,
        row: null,
        href: null,
      };
    }
  }
  if (facts.bookPnl !== null) {
    return {
      id: 'day',
      tone: 'idle',
      text: `Day ${signedUsd(facts.bookPnl)}`,
      source: facts.bookSource,
      asOf: facts.bookAsOf,
      row: facts.bookRow,
      href: null,
    };
  }
  if (facts.bookNav !== null) {
    return {
      id: 'nav',
      tone: 'idle',
      text: `NAV ${usd(facts.bookNav)}`,
      source: facts.bookSource,
      asOf: facts.bookAsOf,
      row: facts.bookRow,
      href: null,
    };
  }
  return {
    id: 'missing',
    tone: 'missing',
    text: 'NO SIGNAL',
    source: facts.bookSource,
    asOf: null,
    row: null,
    href: null,
  };
}

export function dialModel(desk: DeskPayload): DialModel {
  const orrery = desk.orrery;
  const book = latestBook(orrery?.book_daily.value ?? null);
  const deployed = book?.deployed_pct ?? null;
  const nav = book?.nav ?? null;
  const openRisk = book?.open_risk ?? null;
  const riskRatioPct = nav !== null && nav > 0 && openRisk !== null ? (openRisk / nav) * 100 : null;
  const missingBook = book ? null : (orrery?.book_daily.missing_reason ?? 'not_stored');
  const open = openLots(desk.positions);
  const riskRows = orrery?.risk_state.value ?? null;
  const riskById = new Map((riskRows ?? []).map((row) => [row.lot_id, row]));
  if (open.length === 0 && riskRows === null) {
    return {
      deployed,
      deployedAsOf: book?.as_of ?? book?.session_date ?? null,
      deployedRow: book ? `${book.steward}:${book.session_date}` : null,
      openRisk,
      nav,
      riskRatioPct,
      sockets: emptySockets(DEPLOYMENT_RULE.sockets),
      seats: emptySockets(DEPLOYMENT_RULE.earningsSeats),
      overflow: [],
      missingRisk: orrery?.risk_state.missing_reason ?? 'not_stored',
      missingBook,
    };
  }
  const sockets: (SocketFill | null)[] = emptySockets(DEPLOYMENT_RULE.sockets);
  const seats: (SocketFill | null)[] = emptySockets(DEPLOYMENT_RULE.earningsSeats);
  const overflow: SocketFill[] = [];
  for (const lot of open) {
    const risk = riskById.get(lot.id) ?? null;
    const fill: SocketFill = {
      lotId: lot.id,
      symbol: lot.symbol,
      stage: risk?.ratchet_stage ?? 'none',
      earnings: risk?.is_earnings_hold === true,
      seat: risk?.seat_index ?? null,
    };
    if (fill.earnings) {
      const index = fill.seat !== null && fill.seat >= 1 && fill.seat <= DEPLOYMENT_RULE.earningsSeats
        ? fill.seat - 1
        : seats.findIndex((seat) => seat === null);
      if (index >= 0 && seats[index] === null) seats[index] = fill;
      else overflow.push(fill);
      continue;
    }
    const slot = sockets.findIndex((socket) => socket === null);
    if (slot >= 0) sockets[slot] = fill;
    else overflow.push(fill);
  }
  return {
    deployed,
    deployedAsOf: book?.as_of ?? book?.session_date ?? null,
    deployedRow: book ? `${book.steward}:${book.session_date}` : null,
    openRisk,
    nav,
    riskRatioPct,
    sockets,
    seats,
    overflow,
    missingRisk: null,
    missingBook,
  };
}

export function passTally(bundle: OrreryBundle | undefined, nowMs: number): PassTally {
  const month = nyMonth(nowMs);
  const timeline = bundle?.timeline.value ?? [];
  const marks = bundle?.session_marks.value ?? [];
  const byDecision = new Map<string, SessionMark[]>();
  for (const mark of marks) {
    const list = byDecision.get(mark.decision_id) ?? [];
    list.push(mark);
    byDecision.set(mark.decision_id, list);
  }
  const rows: PassView[] = [];
  for (const row of timeline) {
    if (row.kind !== 'pass') continue;
    const later = laterMark(row, byDecision.get(row.ref_id) ?? []);
    const horizon = row.horizon_price;
    const movePct = horizon !== null && horizon > 0 && later.close !== null
      ? ((later.close - horizon) / horizon) * 100
      : null;
    let verdict: PassVerdict | null = null;
    if (movePct !== null && movePct < 0) verdict = 'save';
    if (movePct !== null && movePct > 0) verdict = 'miss';
    rows.push({
      id: row.ref_id || row.at,
      symbol: row.symbol,
      at: row.at,
      reason: row.pass_reason ?? (row.detail || null),
      horizon,
      later: later.close,
      laterSessions: later.sessions,
      verdict,
      movePct,
      source: row.ref_table || 'v_decision_timeline',
    });
  }
  const inMonth = rows.filter((row) => nyMonth(Date.parse(row.at)) === month);
  const scored = inMonth.filter((row) => row.movePct !== null);
  const net = scored.length
    ? scored.reduce((sum, row) => sum + (row.movePct ?? 0), 0) / scored.length
    : null;
  return {
    month,
    saves: inMonth.filter((row) => row.verdict === 'save').length,
    misses: inMonth.filter((row) => row.verdict === 'miss').length,
    unclassified: inMonth.filter((row) => row.verdict === null).length,
    netMovePct: net,
    rows,
  };
}

export function lotStory(bundle: OrreryBundle | undefined, lotId: string): LotStory | null {
  if (!bundle || !lotId) return null;
  const marks = (bundle.lot_marks.value ?? []).filter((row) => row.lot_id === lotId || row.symbol === lotId);
  const risk = (bundle.risk_state.value ?? []).find((row) => row.lot_id === lotId || row.symbol === lotId) ?? null;
  const symbol = marks[0]?.symbol ?? risk?.symbol ?? '';
  const id = risk?.lot_id ?? marks[0]?.lot_id ?? lotId;
  if (!symbol && marks.length === 0 && risk === null) {
    const events = (bundle.timeline.value ?? []).filter((row) => row.lot_id === lotId || row.symbol === lotId);
    const notes = (bundle.narration.value ?? []).filter((row) => row.symbol === lotId || row.related_ids.includes(lotId));
    if (events.length === 0 && notes.length === 0) return null;
  }
  const resolvedSymbol = symbol || lotId;
  const sorted = [...marks].sort((a, b) => a.session_date.localeCompare(b.session_date));
  const log = (bundle.risk_log.value ?? [])
    .filter((row) => row.lot_id === id || row.symbol === resolvedSymbol)
    .sort((a, b) => a.session_date.localeCompare(b.session_date));
  const events = (bundle.timeline.value ?? []).filter((row) => row.lot_id === id || row.symbol === resolvedSymbol);
  const notes = (bundle.narration.value ?? []).filter((row) => row.symbol === resolvedSymbol || row.related_ids.includes(id));
  return {
    lotId: id,
    symbol: resolvedSymbol,
    marks: sorted,
    risk,
    log,
    events,
    notes,
    missingMarks: bundle.lot_marks.missing_reason,
  };
}

export function letterFor(bundle: OrreryBundle | undefined): DailyLetter | null {
  const letters = bundle?.letters.value ?? null;
  if (letters === null || letters.length === 0) return null;
  let best = letters[0] ?? null;
  for (const letter of letters) {
    if (best === null || letter.session_date > best.session_date) best = letter;
  }
  return best;
}

export function letterMissing(bundle: OrreryBundle | undefined): string | null {
  if (letterFor(bundle)) return null;
  return bundle?.letters.missing_reason ?? 'not_stored';
}

export function letterFigures(letter: DailyLetter | null): LetterFigure[] {
  return LETTER_KEYS.map((item) => ({
    key: item.key,
    label: item.label,
    format: item.format,
    value: letter?.numbers ? storedNumber(letter.numbers[item.key]) : null,
  }));
}

export function storedHits(desk: DeskPayload): StoredHit[] {
  const hits: StoredHit[] = [];
  const bundle = desk.orrery;
  for (const row of bundle?.narration.value ?? []) {
    hits.push({
      id: `narration:${row.id}`,
      kind: 'narration',
      title: row.symbol ? `${row.symbol} · ${row.kind}` : row.kind,
      text: row.text,
      href: row.symbol ? lotHref(bundle, row.symbol) : '/letter',
      source: 'agent_narration',
      asOf: row.ts,
    });
  }
  for (const letter of bundle?.letters.value ?? []) {
    hits.push({
      id: `letter:${letter.steward}:${letter.session_date}`,
      kind: 'letter',
      title: `Letter ${letter.session_date}`,
      text: letter.body,
      href: '/letter',
      source: 'daily_letter',
      asOf: letter.published_at ?? letter.session_date,
    });
  }
  for (const row of bundle?.timeline.value ?? []) {
    const text = [row.detail, row.pass_reason, row.action, row.symbol].filter(Boolean).join(' ');
    if (!text.trim()) continue;
    hits.push({
      id: `timeline:${row.ref_table}:${row.ref_id}:${row.at}`,
      kind: 'timeline',
      title: row.symbol ? `${row.symbol} · ${row.action}` : row.action,
      text,
      href: row.lot_id ? `/lot/${row.lot_id}` : '/passes',
      source: row.ref_table || 'v_decision_timeline',
      asOf: row.at,
    });
  }
  for (const lesson of desk.lessons) {
    hits.push(lessonHit(lesson));
  }
  for (const thesis of desk.theses) {
    hits.push(thesisHit(thesis));
  }
  const seen = new Set<string>();
  for (const mark of latestMarks(bundle?.lot_marks.value ?? null)) {
    if (seen.has(mark.symbol)) continue;
    seen.add(mark.symbol);
    hits.push({
      id: `symbol:${mark.lot_id}`,
      kind: 'symbol',
      title: mark.symbol,
      text: mark.symbol,
      href: `/lot/${mark.lot_id}`,
      source: 'lot_daily_marks',
      asOf: mark.session_date,
    });
  }
  return hits;
}

export function searchStored(hits: readonly StoredHit[], query: string): StoredHit[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const matched: StoredHit[] = [];
  for (const hit of hits) {
    if (hit.text.toLowerCase().includes(needle) || hit.title.toLowerCase().includes(needle)) {
      matched.push(hit);
    }
    if (matched.length === 20) break;
  }
  return matched;
}

export function replayFromDesk(desk: DeskPayload): ReplayReady | null {
  try {
    const document = parseChronoscopeDocument(JSON.stringify(chronoscopeWire(desk)));
    const timeline = buildTimeline(document.ledger);
    if (timeline.events.length === 0) return null;
    return { document, timeline };
  } catch {
    return null;
  }
}

export function headerNav(desk: DeskPayload): Proof {
  const book = latestBook(desk.orrery?.book_daily.value ?? null);
  if (book?.nav != null) {
    return {
      label: 'NAV',
      valueText: usd(book.nav),
      table: 'book_daily_state',
      row: `${book.steward}:${book.session_date}`,
      asOf: book.as_of ?? book.session_date,
      missing: null,
    };
  }
  if (desk.book.current_nav !== null) {
    return {
      label: 'NAV',
      valueText: usd(desk.book.current_nav),
      table: 'account_snapshots',
      row: desk.book.account_label,
      asOf: desk.book.observed_at,
      missing: null,
    };
  }
  return {
    label: 'NAV',
    valueText: 'NO SIGNAL',
    table: 'book_daily_state',
    row: null,
    asOf: null,
    missing: desk.orrery?.book_daily.missing_reason ?? 'not_stored',
  };
}

export function navIsDim(asOf: string | null, nowMs: number): boolean {
  if (asOf === null) return false;
  const ms = Date.parse(asOf);
  if (!Number.isFinite(ms)) return false;
  if (usEquitySession(nowMs).status !== 'open') return false;
  return nowMs - ms > DEPLOYMENT_RULE.lightAgeMinutes * 60 * 1000;
}

export function nextOpenLabel(nowMs: number): string | null {
  if (usEquitySession(nowMs).status === 'open') return null;
  for (let step = 0; step < 12; step += 1) {
    const probe = usEquitySession(nowMs + step * 24 * 60 * 60 * 1000);
    if (probe.closeMinutes === null) continue;
    const openMs = etWallMs(probe.date, 9, 30);
    if (openMs === null || openMs <= nowMs) continue;
    return `${ptClock(openMs)} PT`;
  }
  return null;
}

function openBreaches(desk: DeskPayload, openIds: ReadonlySet<string>): OpenBreach[] {
  const rows = desk.watchdog?.breaches ?? [];
  const breaches: OpenBreach[] = [];
  for (const row of rows) {
    if (!openIds.has(row.lot_id)) continue;
    const symbol = row.instrument.trim();
    if (!symbol) continue;
    breaches.push({ lotId: row.lot_id, symbol, asOf: row.mark_at });
  }
  return breaches;
}

function pendingOrders(intents: readonly IntentRow[]): PendingOrder[] {
  const orders: PendingOrder[] = [];
  for (const intent of intents) {
    const status = intent.status.trim().toLowerCase();
    if (!status || SETTLED_INTENT.has(status)) continue;
    const symbol = intent.symbol.trim();
    if (!symbol) continue;
    orders.push({
      id: intent.id,
      symbol,
      side: intent.side.trim().toLowerCase() || 'order',
      quantity: intent.quantity,
      status,
    });
  }
  return orders;
}

function earningsToday(rows: readonly EquityEarningsRow[], seats: ReadonlyMap<string, number | null>): EarningsSeat[] {
  return rows
    .filter((row) => !row.reported)
    .map((row) => ({
      symbol: row.symbol,
      reportDate: row.report_date,
      reportTiming: row.report_timing,
      seatIndex: seats.get(row.symbol) ?? null,
    }))
    .sort((a, b) => (a.reportDate ?? '9999').localeCompare(b.reportDate ?? '9999'));
}

function earningOnDay(earning: EarningsSeat, nowMs: number): boolean {
  if (!earning.reportDate) return false;
  return earning.reportDate === usEquitySession(nowMs).date;
}

function tightest(lots: readonly NearLot[]): NearLot | null {
  let best: NearLot | null = null;
  for (const lot of lots) {
    if (best === null || lot.distancePct < best.distancePct) best = lot;
  }
  return best;
}

function countLabel(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2);
}

function emptySockets(count: number): (SocketFill | null)[] {
  return Array.from({ length: count }, () => null);
}

function laterMark(row: DecisionTimelineRow, marks: readonly SessionMark[]) {
  const stored: { sessions: 1 | 5 | 20; close: number }[] = [];
  if (row.mark_20 !== null) stored.push({ sessions: 20, close: row.mark_20 });
  if (row.mark_5 !== null) stored.push({ sessions: 5, close: row.mark_5 });
  if (row.mark_1 !== null) stored.push({ sessions: 1, close: row.mark_1 });
  for (const mark of marks) stored.push({ sessions: mark.sessions, close: mark.close });
  const preferred = stored.find((mark) => mark.sessions === 20)
    ?? stored.find((mark) => mark.sessions === 5)
    ?? stored.find((mark) => mark.sessions === 1)
    ?? null;
  return { close: preferred?.close ?? null, sessions: preferred?.sessions ?? null };
}

function nyMonth(ms: number): string {
  if (!Number.isFinite(ms)) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(ms));
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  return `${year}-${month}`;
}

function lotHref(bundle: OrreryBundle | undefined, symbol: string): string {
  const mark = (bundle?.lot_marks.value ?? []).find((row) => row.symbol === symbol);
  if (mark) return `/lot/${mark.lot_id}`;
  const risk = (bundle?.risk_state.value ?? []).find((row) => row.symbol === symbol);
  if (risk) return `/lot/${risk.lot_id}`;
  return `/lot/${symbol}`;
}

function lessonHit(lesson: LessonRow): StoredHit {
  return {
    id: `lesson:${String(lesson.id)}`,
    kind: 'lesson',
    title: lesson.lesson_type || 'Lesson',
    text: lesson.summary,
    href: '/passes',
    source: 'research_lessons',
    asOf: lesson.created_at,
  };
}

function thesisHit(thesis: ThesisRow): StoredHit {
  const text = [thesis.name, thesis.summary, thesis.falsifier].filter(Boolean).join(' ');
  return {
    id: `thesis:${thesis.id}`,
    kind: 'thesis',
    title: thesis.name || 'Thesis',
    text,
    href: '/book',
    source: 'theses',
    asOf: thesis.created_at,
  };
}

function chronoscopeWire(desk: DeskPayload) {
  const orrery = desk.orrery;
  return {
    generated_at: desk.generated_at,
    snapshots: desk.snapshots,
    account: desk.account,
    fills: desk.fill_log.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      side: row.side,
      quantity: row.quantity,
      price: row.price,
      executed_at: row.at,
    })),
    intents: desk.intents.map((row) => ({
      id: row.id,
      account_key: row.account_key,
      symbol: row.symbol,
      side: row.side,
    })),
    positions: desk.positions.map((row) => ({
      id: row.id,
      account_key: row.account_key,
      symbol: row.symbol,
      status: row.status,
      quantity: row.quantity,
      average_cost: row.average_cost,
      opened_at: row.opened_at,
      closed_at: row.closed_at,
      invalidation_price: row.invalidation_price ?? null,
    })),
    lessons: desk.lessons.map((row) => ({
      id: row.id,
      lesson_type: row.lesson_type,
      summary: row.summary,
      created_at: row.created_at,
    })),
    benchmarks: desk.benchmarks ?? [],
    exposures: desk.exposures.map((row) => ({
      symbol: row.symbol,
      quantity: row.quantity,
      average_buy_price: row.average_buy_price,
      last_price: row.last_price,
      observed_at: row.observed_at,
      account_last4: row.account_last4,
    })),
    lot_daily_marks: (orrery?.lot_marks.value ?? []).map((row) => ({
      id: `${row.lot_id}:${row.session_date}`,
      lot_id: row.lot_id,
      position_episode_id: row.lot_id,
      symbol: row.symbol,
      session_date: row.session_date,
      open: row.open,
      high: row.high,
      low: row.low,
      close: row.close,
      prev_close: row.prev_close,
      day_change_pct: row.day_change_pct,
    })),
    agent_narration: (orrery?.narration.value ?? []).map((row) => ({
      id: row.id,
      steward: row.steward,
      at: row.ts,
      kind: row.kind,
      text: row.text,
    })),
    decision_timeline: (orrery?.timeline.value ?? []).map((row) => ({
      id: row.ref_id,
      steward: row.steward,
      at: row.at,
      symbol: row.symbol,
      action: row.action,
      reason: row.pass_reason ?? row.detail,
    })),
    book_daily_state: (orrery?.book_daily.value ?? []).map((row) => ({
      id: `${row.steward}:${row.session_date}`,
      steward: row.steward,
      session_date: row.session_date,
      nav: row.nav,
      cash: row.cash,
      deployed_pct: row.deployed_pct,
      hwm: row.hwm,
      drawdown_pct: row.drawdown_pct,
      realized_pnl_day: row.realized_pnl_day,
      spy_close: row.spy_close,
      open_lots: lotBags(row.open_lots),
    })),
  };
}

function lotBags(lots: BookDay['open_lots']): z.infer<typeof LotBag>[] {
  const value = lots;
  const list = z.array(z.unknown()).safeParse(value);
  if (!list.success) return [];
  const bags: z.infer<typeof LotBag>[] = [];
  for (const item of list.data) {
    const parsed = LotBag.safeParse(item);
    if (parsed.success && parsed.data.symbol) bags.push(parsed.data);
  }
  return bags;
}

function etWallMs(date: string, hour: number, minute: number): number | null {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const guess = Date.parse(`${date}T${hh}:${mm}:00Z`);
  if (!Number.isFinite(guess)) return null;
  const wall = nyWallMinutes(guess);
  if (wall === null) return null;
  const wallUtc = Date.parse(`${wall.date}T${String(Math.floor(wall.minutes / 60)).padStart(2, '0')}:${String(wall.minutes % 60).padStart(2, '0')}:00Z`);
  if (!Number.isFinite(wallUtc)) return null;
  return guess - (wallUtc - guess);
}

function nyWallMinutes(ms: number): { date: string; minutes: number } | null {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  if (!Number.isFinite(minutes)) return null;
  return { date, minutes };
}

function ptClock(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
  }).format(new Date(ms));
}
