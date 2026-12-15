import { formatSessionDay } from './clock';
import type { BookDayRecord, DeskBundle } from './parse';
import { missing, traced } from './trace';
import type { DayOne, SpyCompare, Traced } from './types';

function quantDays(bundle: DeskBundle): BookDayRecord[] {
  return bundle.bookDaily
    .filter((row) => row.steward === 'quantanamo')
    .sort((left, right) => (left.sessionDate < right.sessionDate ? -1 : left.sessionDate > right.sessionDate ? 1 : 0));
}

function sinceInstant(note: string | null): string | null {
  if (note === null) return null;
  const match = note.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/);
  if (match === null) return null;
  const ms = Date.parse(match[0]);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function bookReturn(start: number | null, end: number | null, row: BookDayRecord | null): Traced<number> {
  if (start === null || end === null || start === 0 || row === null) {
    return missing('book_daily_state', 'nav', 'not_stored');
  }
  return traced((end - start) / start, row.table, `quantanamo:${row.sessionDate}`, 'nav', row.asOf, null);
}

function spyMap(bundle: DeskBundle): Map<string, { close: number; table: string }> {
  const closes = new Map<string, { close: number; table: string }>();
  for (const row of bundle.bookDaily) {
    if (row.steward !== 'quantanamo' || row.spyClose === null) continue;
    closes.set(row.sessionDate, { close: row.spyClose, table: row.table });
  }
  for (const row of bundle.benchmarks) {
    if (row.symbol !== 'SPY') continue;
    closes.set(row.sessionDate, { close: row.close, table: 'benchmarks' });
  }
  return closes;
}

function compareSpy(days: readonly BookDayRecord[], bundle: DeskBundle): SpyCompare {
  const spy = spyMap(bundle);
  const common = days.filter((row) => row.nav !== null && spy.has(row.sessionDate));
  const first = common[0] ?? null;
  const last = common.length > 0 ? common[common.length - 1] ?? null : null;
  const bookEnd = days.length > 0 ? days[days.length - 1] ?? null : null;
  if (first === null || last === null || bookEnd === null || first.nav === null || last.nav === null) {
    return {
      label: 'no signal',
      aligned: false,
      bookFrom: null,
      bookTo: null,
      spyFrom: null,
      spyTo: null,
      bookReturn: missing('book_daily_state', 'nav', 'not_stored'),
      spyReturn: missing('benchmarks', 'close', 'not_stored'),
    };
  }
  const startSpy = spy.get(first.sessionDate);
  const endSpy = spy.get(last.sessionDate);
  if (startSpy === undefined || endSpy === undefined || startSpy.close === 0) {
    return {
      label: 'no signal',
      aligned: false,
      bookFrom: first.sessionDate,
      bookTo: last.sessionDate,
      spyFrom: null,
      spyTo: null,
      bookReturn: bookReturn(first.nav, last.nav, last),
      spyReturn: missing('benchmarks', 'close', 'not_stored'),
    };
  }
  const endLags = last.sessionDate !== bookEnd.sessionDate;
  const startLags = first.sessionDate !== days[0]?.sessionDate;
  const endLabel = formatSessionDay(last.sessionDate);
  const startLabel = formatSessionDay(first.sessionDate);
  let label = 'SPY over the same dates';
  if (endLags) label = endLabel === null ? 'no signal' : `SPY through ${endLabel}`;
  else if (startLags) label = startLabel === null ? 'no signal' : `SPY from ${startLabel}`;
  return {
    label,
    aligned: !endLags && !startLags,
    bookFrom: first.sessionDate,
    bookTo: last.sessionDate,
    spyFrom: first.sessionDate,
    spyTo: last.sessionDate,
    bookReturn: bookReturn(first.nav, last.nav, last),
    spyReturn: traced(
      (endSpy.close - startSpy.close) / startSpy.close,
      endSpy.table,
      `SPY:${last.sessionDate}`,
      'close',
      last.sessionDate,
      null,
    ),
  };
}

function peakSession(days: readonly BookDayRecord[], hwm: number | null): string | null {
  if (hwm === null) return null;
  for (const row of days) {
    if (row.nav !== null && Math.abs(row.nav - hwm) < 0.02) return row.sessionDate;
  }
  return null;
}

export function buildDayOne(bundle: DeskBundle): DayOne {
  const book = bundle.book;
  const days = quantDays(bundle);
  const latest = days.length > 0 ? days[days.length - 1] ?? null : null;
  const rowId = latest === null ? null : `quantanamo:${latest.sessionDate}`;
  const sinceAt = sinceInstant(book?.vsStartNote ?? null);
  const sinceDay = sinceAt === null ? null : formatSessionDay(sinceAt.slice(0, 10));
  const nav = book?.currentNav ?? null;
  const vsStart = book?.vsStart ?? null;
  const starting = book?.startingNav ?? null;
  const drawdown = latest?.drawdownPct ?? null;
  const fromPeak = drawdown === null ? null : -drawdown;
  const score = bundle.scorecard?.unit === 'SOL' ? null : bundle.scorecard;
  const observed = book?.observedAt ?? null;
  const writer = book?.writer ?? null;

  const navTrace: Traced<number> = nav === null
    ? missing('book', 'current_nav', 'not_stored')
    : traced(nav, 'book', book?.label ?? null, 'current_nav', observed, writer);
  const vsTrace: Traced<number> = vsStart === null
    ? missing('book', 'vs_start', 'not_stored')
    : traced(vsStart, 'book', book?.label ?? null, 'vs_start', observed, writer);
  const vsPct: Traced<number> = vsStart === null || starting === null || starting === 0
    ? missing('book', 'vs_start', 'not_stored')
    : traced(vsStart / starting, 'book', book?.label ?? null, 'vs_start', observed, writer);
  const peakTrace: Traced<number> = latest === null || latest.hwm === null || rowId === null
    ? missing('book_daily_state', 'hwm', 'not_stored')
    : traced(latest.hwm, latest.table, rowId, 'hwm', latest.asOf, null);
  const fromTrace: Traced<number> = fromPeak === null || latest === null || rowId === null
    ? missing('book_daily_state', 'drawdown_pct', 'not_stored')
    : traced(fromPeak, latest.table, rowId, 'drawdown_pct', latest.asOf, null);
  const dayTrace: Traced<number> = book?.dayPnl === null || book === null
    ? missing('book', 'day_pnl', 'not_stored')
    : traced(book.dayPnl, 'book', book.label, 'day_pnl', observed, writer);
  const deployedTrace: Traced<number> = latest === null || latest.deployedPct === null || rowId === null
    ? missing('book_daily_state', 'deployed_pct', 'not_stored')
    : traced(latest.deployedPct, latest.table, rowId, 'deployed_pct', latest.asOf, null);
  const riskTrace: Traced<number> = latest === null || latest.openRisk === null || rowId === null
    ? missing('book_daily_state', 'open_risk', 'not_stored')
    : traced(latest.openRisk, latest.table, rowId, 'open_risk', latest.asOf, null);
  const cashTrace: Traced<number> = book?.cash === null || book === null
    ? missing('book', 'cash', 'not_stored')
    : traced(book.cash, 'book', book.label, 'cash', observed, writer);

  return {
    sinceLabel: sinceDay,
    sinceAt,
    nav: navTrace,
    vsStart: vsTrace,
    vsStartPct: vsPct,
    fromPeakPct: fromTrace,
    peak: peakTrace,
    peakSession: peakSession(days, latest?.hwm ?? null),
    dayPnl: dayTrace,
    deployedPct: deployedTrace,
    openRisk: riskTrace,
    cash: cashTrace,
    trades: score === null || score.trades === null
      ? missing('scorecard', 'trades', 'not_stored')
      : traced(score.trades, 'scorecard', score.steward, 'trades', observed, null),
    wins: score === null || score.wins === null
      ? missing('scorecard', 'wins', 'not_stored')
      : traced(score.wins, 'scorecard', score.steward, 'wins', observed, null),
    hitRate: score === null || score.hitRate === null
      ? missing('scorecard', 'hit_rate', 'not_stored')
      : traced(score.hitRate, 'scorecard', score.steward, 'hit_rate', observed, null),
    expectancy: score === null || score.expectancy === null
      ? missing('scorecard', 'expectancy', 'not_stored')
      : traced(score.expectancy, 'scorecard', score.steward, 'expectancy', observed, null),
    spy: compareSpy(days, bundle),
  };
}
