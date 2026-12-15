/**
 * Ordered keyframes from stored ledger rows.
 * Playback steps onto a real observation. It does not blend toward the next
 * print. A trading session inside the book span with neither an account
 * snapshot nor a book_daily_state row is a gap: totals stay null.
 */

import { detectMilestones } from './milestones';
import { isTradingDay, sessionOf, tradingDaysBetween } from './sessions';
import type {
  BookPrint,
  ChronoscopeEvent,
  ChronoscopeKind,
  ChronoscopeLedger,
  DailyPrint,
  EventFigures,
  FrameCue,
  NavConflict,
  SnapshotPrint,
  SpyPrint,
  StoredRef,
  Timeline,
} from './types';
import { emptyFigures } from './types';

const BOOK_GAP = 'no account_snapshots or book_daily_state for this session';
const SPY_GAP = 'no benchmark_closes for this session';

function kindRank(kind: ChronoscopeKind): number {
  if (kind === 'entry') return 0;
  if (kind === 'fill') return 1;
  if (kind === 'exit') return 2;
  if (kind === 'snapshot') return 3;
  if (kind === 'daily') return 4;
  if (kind === 'lot_mark') return 5;
  if (kind === 'benchmark') return 6;
  if (kind === 'decision') return 7;
  if (kind === 'pass') return 8;
  if (kind === 'outcome') return 9;
  if (kind === 'narration') return 10;
  if (kind === 'lesson') return 11;
  if (kind === 'gap') return 12;
  return 13;
}

function compareEvents(a: ChronoscopeEvent, b: ChronoscopeEvent): number {
  if (a.at_ms !== b.at_ms) return a.at_ms - b.at_ms;
  const byKind = kindRank(a.kind) - kindRank(b.kind);
  if (byKind !== 0) return byKind;
  return a.id.localeCompare(b.id);
}

function eventId(kind: ChronoscopeKind, ref: StoredRef | null, sessionDate: string): string {
  if (kind === 'gap') return `gap:book:${sessionDate}`;
  if (!ref) return `${kind}:${sessionDate}`;
  return `${kind}:${ref.table}:${ref.row_id}`;
}

function makeEvent(
  kind: ChronoscopeKind,
  at: string,
  atMs: number,
  symbol: string | null,
  side: string | null,
  text: string | null,
  textKind: string | null,
  ref: StoredRef | null,
  gapReason: string | null,
  figures: EventFigures,
): ChronoscopeEvent {
  const sessionDate = sessionOf(at);
  return {
    id: eventId(kind, ref, sessionDate),
    kind,
    at,
    at_ms: atMs,
    session_date: sessionDate,
    symbol,
    side,
    text,
    text_kind: textKind,
    ref,
    gap_reason: gapReason,
    ...figures,
  };
}

function snapshotEvent(row: SnapshotPrint): ChronoscopeEvent {
  return makeEvent(
    'snapshot',
    row.at,
    row.at_ms,
    null,
    null,
    null,
    null,
    row.nav.ref,
    null,
    {
      ...emptyFigures(),
      nav: row.nav,
      cash: row.cash,
      equity: row.equity,
      buying_power: row.buying_power,
    },
  );
}

function dailyEvent(row: DailyPrint): ChronoscopeEvent {
  return makeEvent(
    'daily',
    row.at,
    row.at_ms,
    null,
    null,
    null,
    null,
    row.nav.ref,
    null,
    {
      ...emptyFigures(),
      nav: row.nav,
      cash: row.cash,
    },
  );
}

function printFromSnapshot(row: SnapshotPrint): BookPrint {
  return {
    event_id: `snapshot:account_snapshots:${row.row_id}`,
    at: row.at,
    at_ms: row.at_ms,
    session_date: row.session_date,
    nav: row.nav,
    cash: row.cash,
    equity: row.equity,
    buying_power: row.buying_power,
  };
}

function printFromDaily(row: DailyPrint): BookPrint {
  return {
    event_id: `daily:book_daily_state:${row.row_id}`,
    at: row.at,
    at_ms: row.at_ms,
    session_date: row.session_date,
    nav: row.nav,
    cash: row.cash,
    equity: null,
    buying_power: null,
  };
}

function bookConflicts(snapshots: SnapshotPrint[], daily: DailyPrint[]): NavConflict[] {
  const conflicts: NavConflict[] = [];
  for (const row of daily) {
    const sameDay = snapshots.filter((snapshot) => snapshot.session_date === row.session_date);
    const last = sameDay.slice().sort((a, b) => a.at_ms - b.at_ms)[sameDay.length - 1];
    if (!last) continue;
    if (last.nav.value === row.nav.value) continue;
    conflicts.push({
      session_date: row.session_date,
      snapshot: last.nav,
      daily: row.nav,
    });
  }
  return conflicts;
}

function sessionSet(dates: string[]): Set<string> {
  return new Set(dates);
}

function extremeDate(dates: string[], end: boolean): string | null {
  if (dates.length === 0) return null;
  const ordered = dates.slice().sort((a, b) => a.localeCompare(b));
  return end ? ordered[ordered.length - 1] ?? null : ordered[0] ?? null;
}

function gapSessions(start: string | null, end: string | null, covered: Set<string>): string[] {
  if (!start || !end) return [];
  return tradingDaysBetween(start, end).filter((date) => !covered.has(date));
}

function latestPrintIndex(prints: BookPrint[], atMs: number): number {
  let found = -1;
  for (let index = 0; index < prints.length; index += 1) {
    const print = prints[index];
    if (!print) continue;
    if (print.at_ms <= atMs) found = index;
    else break;
  }
  return found;
}

function buildCues(
  events: ChronoscopeEvent[],
  prints: BookPrint[],
  bookGaps: Set<string>,
  spy: SpyPrint[],
  spyGaps: Set<string>,
): FrameCue[] {
  const spyIndex = new Map<string, number>();
  spy.forEach((row, index) => {
    spyIndex.set(row.session_date, index);
  });
  let voice = -1;
  return events.map((event, index) => {
    if (event.kind === 'narration') voice = index;
    const blocked = bookGaps.has(event.session_date);
    const printIndex = blocked ? -1 : latestPrintIndex(prints, event.at_ms);
    const print = printIndex >= 0 ? prints[printIndex] ?? null : null;
    const spyAt = spyIndex.get(event.session_date);
    return {
      print_index: print ? printIndex : null,
      book_gap: blocked ? BOOK_GAP : null,
      held: print ? print.event_id !== event.id : false,
      spy_index: spyAt === undefined ? null : spyAt,
      spy_gap: spyGaps.has(event.session_date) ? SPY_GAP : null,
      voice_index: voice < 0 ? null : voice,
      voice_held: voice >= 0 && voice !== index,
    };
  });
}

function todayIndex(events: ChronoscopeEvent[], prints: BookPrint[]): number {
  let latest: BookPrint | null = null;
  for (const print of prints) {
    if (!latest || print.at_ms > latest.at_ms || (print.at_ms === latest.at_ms && print.event_id.startsWith('snapshot:'))) {
      latest = print;
    }
  }
  if (!latest) return -1;
  const index = events.findIndex((event) => event.id === latest.event_id);
  return index;
}

export function buildTimeline(ledger: ChronoscopeLedger): Timeline {
  const conflicts = bookConflicts(ledger.snapshots, ledger.daily);
  const snapshotSessions = sessionSet(ledger.snapshots.map((row) => row.session_date));
  const dailyOnly = ledger.daily.filter((row) => !snapshotSessions.has(row.session_date));
  const prints = [
    ...ledger.snapshots.map(printFromSnapshot),
    ...dailyOnly.map(printFromDaily),
  ].sort((a, b) => a.at_ms - b.at_ms || a.event_id.localeCompare(b.event_id));

  const events: ChronoscopeEvent[] = [];
  for (const row of ledger.snapshots) events.push(snapshotEvent(row));
  for (const row of dailyOnly) events.push(dailyEvent(row));
  for (const row of ledger.fills) {
    events.push(makeEvent('fill', row.at, row.at_ms, row.symbol, row.side, null, null, row.price.ref, null, {
      ...emptyFigures(),
      quantity: row.quantity,
      price: row.price,
    }));
  }
  for (const row of ledger.episodes) {
    if (row.opened_at && row.opened_ms !== null) {
      const ref: StoredRef = {
        table: 'position_episodes',
        row_id: row.row_id,
        column: 'opened_at',
        observed_at: row.opened_at,
      };
      events.push(makeEvent('entry', row.opened_at, row.opened_ms, row.symbol, 'buy', null, null, ref, null, {
        ...emptyFigures(),
        quantity: row.quantity,
        price: row.average_cost,
      }));
    }
    if (row.closed_at && row.closed_ms !== null) {
      const ref: StoredRef = {
        table: 'position_episodes',
        row_id: row.row_id,
        column: 'closed_at',
        observed_at: row.closed_at,
      };
      events.push(makeEvent('exit', row.closed_at, row.closed_ms, row.symbol, 'sell', null, null, ref, null, {
        ...emptyFigures(),
        quantity: row.quantity,
      }));
    }
  }
  for (const row of ledger.passes) {
    const ref: StoredRef = {
      table: row.table,
      row_id: row.row_id,
      column: 'reason',
      observed_at: row.at,
    };
    events.push(makeEvent('pass', row.at, row.at_ms, row.symbol, null, row.reason, 'pass', ref, null, emptyFigures()));
  }
  for (const row of ledger.lessons) {
    const ref: StoredRef = {
      table: 'research_lessons',
      row_id: row.row_id,
      column: 'summary',
      observed_at: row.at,
    };
    events.push(makeEvent('lesson', row.at, row.at_ms, null, null, row.summary, row.lesson_type, ref, null, emptyFigures()));
  }
  for (const row of ledger.benchmarks) {
    events.push(makeEvent('benchmark', row.at, row.at_ms, 'SPY', null, null, null, row.close.ref, null, {
      ...emptyFigures(),
      price: row.close,
    }));
  }
  for (const row of ledger.lot_marks) {
    const ref: StoredRef = row.close?.ref ?? {
      table: 'lot_daily_marks',
      row_id: row.row_id,
      column: 'close',
      observed_at: row.at,
    };
    events.push(makeEvent('lot_mark', row.at, row.at_ms, row.symbol, null, null, null, ref, null, {
      ...emptyFigures(),
      price: row.close,
      open: row.open,
      high: row.high,
      low: row.low,
      prev_close: row.prev_close,
      day_change_pct: row.day_change_pct,
    }));
  }
  for (const row of ledger.narration) {
    const ref: StoredRef = {
      table: 'agent_narration',
      row_id: row.row_id,
      column: 'text',
      observed_at: row.at,
    };
    events.push(makeEvent('narration', row.at, row.at_ms, null, null, row.text, row.kind, ref, null, emptyFigures()));
  }
  for (const row of ledger.decisions) {
    const ref: StoredRef = {
      table: row.table,
      row_id: row.row_id,
      column: 'action',
      observed_at: row.at,
    };
    const kind: ChronoscopeKind = row.action === 'pass' ? 'pass' : 'decision';
    events.push(makeEvent(kind, row.at, row.at_ms, row.symbol, null, row.reason, row.action, ref, null, emptyFigures()));
  }
  for (const row of ledger.outcomes) {
    events.push(makeEvent('outcome', row.at, row.at_ms, row.symbol, null, null, null, row.realized_pnl.ref, null, {
      ...emptyFigures(),
      pnl: row.realized_pnl,
    }));
  }

  const bookDates = prints.map((print) => print.session_date);
  const bookStart = extremeDate(bookDates, false);
  const bookEnd = extremeDate(bookDates, true);
  const covered = sessionSet(bookDates);
  const gaps = gapSessions(bookStart, bookEnd, covered);
  const eventSessions = sessionSet(events.map((event) => event.session_date));
  for (const date of gaps) {
    if (eventSessions.has(date) || !isTradingDay(date)) continue;
    const at = `${date}T21:00:00.000Z`;
    const atMs = Date.parse(at);
    events.push(makeEvent('gap', at, atMs, null, null, null, null, null, BOOK_GAP, emptyFigures()));
  }

  const spy = ledger.benchmarks.slice().sort((a, b) => a.session_date.localeCompare(b.session_date) || a.row_id.localeCompare(b.row_id));
  const spyDates = sessionSet(spy.map((row) => row.session_date));
  for (const row of ledger.daily) {
    if (!row.spy || spyDates.has(row.session_date)) continue;
    spyDates.add(row.session_date);
    spy.push({
      row_id: row.row_id,
      session_date: row.session_date,
      at: row.at,
      at_ms: row.at_ms,
      close: row.spy,
      table: 'book_daily_state',
    });
    events.push(makeEvent('benchmark', row.at, row.at_ms, 'SPY', null, null, null, row.spy.ref, null, {
      ...emptyFigures(),
      price: row.spy,
    }));
  }
  spy.sort((a, b) => a.session_date.localeCompare(b.session_date) || a.at_ms - b.at_ms);
  const spyCovered = sessionSet(spy.map((row) => row.session_date));
  const spyStart = extremeDate(spy.map((row) => row.session_date), false);
  const spyEndDate = extremeDate(spy.map((row) => row.session_date), true);
  const spyEnd = spyEndDate && bookEnd && bookEnd > spyEndDate ? bookEnd : spyEndDate;
  const spyHoles = gapSessions(spyStart, spyEnd, spyCovered);

  events.sort(compareEvents);
  const milestones = detectMilestones({ events, prints, outcomes: ledger.outcomes });
  const cues = buildCues(events, prints, sessionSet(gaps), spy, sessionSet(spyHoles));

  return {
    events,
    cues,
    prints,
    episodes: ledger.episodes,
    lot_marks: ledger.lot_marks,
    daily_by_session: ledger.daily,
    exposures: ledger.exposures,
    spy,
    milestones,
    conflicts,
    gap_sessions: gaps,
    spy_gap_sessions: spyHoles,
    today_index: todayIndex(events, prints),
  };
}
