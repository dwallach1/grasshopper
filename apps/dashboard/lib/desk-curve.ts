/**
 * Geometry for the night-desk charts. Every point is a ledger mark.
 * A missing price stays off the line. Drawdown is the running peak of a
 * real level series, not a second published curve. SPY is an official close
 * rebased to the book start. A missing close stays off the line.
 */

export type CurvePoint = { time: number; value: number };

export function finiteCurve(points: readonly CurvePoint[]): CurvePoint[] {
  return points
    .filter((point) => Number.isFinite(point.time) && Number.isFinite(point.value))
    .slice()
    .sort((a, b) => a.time - b.time || a.value - b.value);
}

/**
 * Percent below the running peak of a positive level series (NAV, mark).
 * Zero at each new high. Empty when no positive level exists.
 */
export function drawdownPercent(levels: readonly CurvePoint[]): CurvePoint[] {
  const rows = finiteCurve(levels).filter((point) => point.value > 0);
  let peak = Number.NEGATIVE_INFINITY;
  return rows.map((point) => {
    if (point.value > peak) peak = point.value;
    return { time: point.time, value: ((point.value - peak) / peak) * 100 };
  });
}

export function chartDomain(values: readonly number[]): { min: number; max: number } | null {
  const finite = values.filter((value) => Number.isFinite(value));
  if (!finite.length) return null;
  let min = Math.min(...finite);
  let max = Math.max(...finite);
  if (min === max) {
    const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.05 : 1;
    min -= pad;
    max += pad;
  }
  return { min, max };
}

/** Share of the way across a domain. Null when the domain has no span. */
export function unitSpan(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return null;
  const span = max - min;
  if (!(span > 0)) return null;
  return (value - min) / span;
}

/** Within 1% of the line, on it, or through it. Missing prices are not near. */
export const NEAR_LINE = 0.01;

/**
 * Signed distance to the invalidation, as a fraction of the mark when the
 * line is still underneath, or of the line when the mark has gone through.
 * Missing prices sort last (positive infinity).
 */
export function lineSortKey(
  mark: number | null | undefined,
  line: number | null | undefined,
): number {
  if (mark == null || line == null) return Number.POSITIVE_INFINITY;
  if (!(mark > 0) || !(line > 0) || !Number.isFinite(mark) || !Number.isFinite(line)) {
    return Number.POSITIVE_INFINITY;
  }
  if (mark <= line) return (mark - line) / line;
  return (mark - line) / mark;
}

export function nearLine(
  mark: number | null | undefined,
  line: number | null | undefined,
): boolean {
  const key = lineSortKey(mark, line);
  return Number.isFinite(key) && key <= NEAR_LINE;
}

/** Whole days since open. Null when the open time is missing or in the future. */
export function heldDays(openedAt: string | null | undefined, nowMs: number): number | null {
  if (!openedAt || !Number.isFinite(nowMs)) return null;
  const open = Date.parse(openedAt);
  if (!Number.isFinite(open)) return null;
  const days = Math.floor((nowMs - open) / 86_400_000);
  if (days < 0) return null;
  return days;
}

export type TrackKind = 'entry' | 'mark' | 'line' | 'other';

export type TrackMark = { kind: TrackKind; price: number };

export type PlacedMark = TrackMark & { at: number };

/**
 * Place real prices on one track. A lone price is centered by padding the
 * scale, not by inventing another print.
 */
export function priceTrack(marks: readonly TrackMark[]): { marks: PlacedMark[] } | null {
  const finite = marks.filter((mark) => Number.isFinite(mark.price) && mark.price > 0);
  if (!finite.length) return null;
  let min = Math.min(...finite.map((mark) => mark.price));
  let max = Math.max(...finite.map((mark) => mark.price));
  if (min === max) {
    const pad = min * 0.02;
    min -= pad;
    max += pad;
  }
  const span = max - min;
  return {
    marks: finite.map((mark) => ({ ...mark, at: (mark.price - min) / span })),
  };
}

export type AttributionLot = { name: string; pnl: number };

/** Lots with a real P/L, largest absolute first. Unmarked lots stay off. */
export function pnlAttribution(
  lots: readonly { name: string; pnl: number | null | undefined }[],
): AttributionLot[] {
  return lots
    .filter((row): row is AttributionLot => row.pnl != null && Number.isFinite(row.pnl))
    .slice()
    .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl) || a.name.localeCompare(b.name));
}

export function lessonDisposition(row: {
  retired_at?: string | null;
  seed_kept_at?: string | null;
  incorporated?: boolean;
}): 'retired' | 'kept' | 'playbook' | 'open' {
  if (row.retired_at) return 'retired';
  if (row.seed_kept_at) return 'kept';
  if (row.incorporated) return 'playbook';
  return 'open';
}

export type BenchmarkClose = {
  symbol: string;
  session_date: string;
  close: number;
};

const SESSION_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** New York calendar date for a unix second. Null when the instant is not finite. */
export function sessionDateFromUnix(unixSeconds: number): string | null {
  if (!Number.isFinite(unixSeconds)) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(unixSeconds * 1000));
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) return null;
  return `${year}-${month}-${day}`;
}

/**
 * SPY percent versus the last official close on or before the book start.
 * Later sessions only. No interpolated day. Empty when no anchor close exists.
 */
export function rebaseSpy(
  closes: readonly BenchmarkClose[],
  startUnix: number,
): CurvePoint[] {
  const start = sessionDateFromUnix(startUnix);
  if (!start) return [];
  const rows = closes
    .filter((row) => row.symbol === 'SPY' && SESSION_DATE.test(row.session_date) && row.close > 0 && Number.isFinite(row.close))
    .slice()
    .sort((a, b) => a.session_date.localeCompare(b.session_date) || a.close - b.close);
  let anchor: BenchmarkClose | null = null;
  for (const row of rows) {
    if (row.session_date <= start) anchor = row;
  }
  if (!anchor) return [];
  const base = anchor;
  return rows
    .filter((row) => row.session_date >= base.session_date)
    .map((row) => ({
      time: Date.parse(`${row.session_date}T21:00:00Z`) / 1000,
      value: ((row.close / base.close) - 1) * 100,
    }));
}

/**
 * SPY versus the book only when a stored close reaches the book.
 * A series that ends years earlier is not a 0% result.
 */
export function spyRead(
  closes: readonly BenchmarkClose[],
  startUnix: number,
  atMs: number,
): { value: number | null; through: string | null } {
  const rows = closes
    .filter((row) => row.symbol === 'SPY' && SESSION_DATE.test(row.session_date) && row.close > 0)
    .slice()
    .sort((a, b) => a.session_date.localeCompare(b.session_date));
  const through = rows.length ? rows[rows.length - 1].session_date : null;
  const start = sessionDateFromUnix(startUnix);
  if (!through || !start) return { value: null, through };
  const newest = Date.parse(`${through}T00:00:00Z`);
  const startMs = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(newest) || !Number.isFinite(startMs) || newest < startMs - 7 * 86_400_000) {
    return { value: null, through };
  }
  return { value: seriesAsOf(rebaseSpy(closes, startUnix), atMs), through };
}

/** Last value at or before atMs. Points must be time-sorted. Null when none qualify. */
export function seriesAsOf(points: readonly CurvePoint[], atMs: number): number | null {
  if (!Number.isFinite(atMs)) return null;
  let value: number | null = null;
  for (const point of points) {
    if (point.time * 1000 <= atMs) value = point.value;
    else break;
  }
  return value;
}

export function mapBenchmarkCloses(rows: readonly { symbol?: unknown; session_date?: unknown; close?: unknown }[]): BenchmarkClose[] {
  const out: BenchmarkClose[] = [];
  for (const row of rows) {
    const symbol = typeof row.symbol === 'string' ? row.symbol.trim().toUpperCase() : '';
    const session = typeof row.session_date === 'string' ? row.session_date.slice(0, 10) : '';
    const close = typeof row.close === 'number' ? row.close : Number(row.close);
    if (symbol !== 'SPY' || !SESSION_DATE.test(session) || !(close > 0) || !Number.isFinite(close)) continue;
    out.push({ symbol, session_date: session, close });
  }
  return out.sort((a, b) => a.session_date.localeCompare(b.session_date));
}

export function lessonDispositionLabel(state: ReturnType<typeof lessonDisposition>): string {
  if (state === 'retired') return 'retired';
  if (state === 'kept') return 'kept as a seed';
  if (state === 'playbook') return 'in the playbook';
  return 'open';
}
