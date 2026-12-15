/**
 * Positions on the field. Radius is distance to the lot's own stop.
 * A missing mark or line is not placed on that scale.
 */
import type { BooksLot, BooksSection } from './steward-books';
import { lineSortKey, nearLine } from './desk-curve';

export type FieldKind = 'room' | 'near' | 'through' | 'unmarked';
export type FieldHue = 'up' | 'down' | 'flat' | 'unmarked';

export type FieldBody = {
  id: string;
  name: string;
  steward: string;
  angle: number;
  /** 0 is the center (far from the stop). 1 is the horizon (the stop). */
  radius: number;
  kind: FieldKind;
  /** Relative glyph size. 1 is the largest marked value in this set. */
  size: number;
  hue: FieldHue;
  value: number | null;
  pnl: number | null;
  changePct: number | null;
  mark: number | null;
  entry: number | null;
  line: number | null;
  why: string;
  symbol: string;
  unit: 'USD' | 'SOL';
  life: 'live' | 'closed';
  openedAt: string | null;
  closedAt: string | null;
};

export function fieldAngle(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000 * Math.PI * 2;
}

export function fieldPlacement(mark: number | null, line: number | null): { radius: number; kind: FieldKind } {
  const key = lineSortKey(mark, line);
  if (!Number.isFinite(key)) return { radius: 0.62, kind: 'unmarked' };
  if (key <= 0) return { radius: 1, kind: 'through' };
  if (nearLine(mark, line)) return { radius: 0.94, kind: 'near' };
  const room = Math.min(key, 0.5) / 0.5;
  return { radius: 0.9 - room * 0.7, kind: 'room' };
}

function hueOf(pnl: number | null): FieldHue {
  if (pnl === null || !Number.isFinite(pnl) || pnl === 0) return pnl === 0 ? 'flat' : 'unmarked';
  return pnl > 0 ? 'up' : 'down';
}

function lotValue(lot: BooksLot): number | null {
  const mark = lot.holding.mark;
  const size = lot.holding.size;
  if (mark === null || size === null || !(mark > 0) || !(size > 0)) return null;
  return mark * size;
}

export function fieldBodies(
  sections: readonly BooksSection[],
  openedAt: ReadonlyMap<string, string>,
  closedAt: ReadonlyMap<string, string> = new Map(),
): FieldBody[] {
  const live = sections.flatMap((section) => section.open.map((lot) => ({ section, lot, life: 'live' as const })));
  const closed = sections.flatMap((section) => section.closed.map((lot) => ({ section, lot, life: 'closed' as const })));
  const values = live.map((row) => lotValue(row.lot)).filter((value): value is number => value !== null && value > 0);
  const peak = values.length ? Math.max(...values) : 0;
  return [...live, ...closed].map(({ section, lot, life }) => {
    const mark = lot.holding.mark;
    const line = lot.holding.invalidation?.price ?? null;
    const place = life === 'closed'
      ? { radius: 1.08, kind: 'through' as const }
      : fieldPlacement(mark, line);
    const value = lotValue(lot);
    const pnl = lot.holding.upl;
    return {
      id: lot.holding.id,
      name: lot.name,
      steward: section.slug,
      angle: fieldAngle(lot.holding.id),
      radius: place.radius,
      kind: place.kind,
      size: value !== null && peak > 0 ? 0.45 + 0.55 * Math.sqrt(value / peak) : 0.38,
      hue: hueOf(pnl),
      value,
      pnl: pnl !== null && Number.isFinite(pnl) ? pnl : null,
      changePct: lot.holding.change_pct,
      mark,
      entry: lot.holding.cost,
      line,
      why: lot.why,
      symbol: lot.holding.glyph,
      unit: section.unit,
      life,
      openedAt: openedAt.get(lot.holding.glyph) ?? openedAt.get(lot.name) ?? null,
      closedAt: closedAt.get(lot.holding.glyph) ?? closedAt.get(lot.name) ?? null,
    };
  });
}

/**
 * Who was open at t. Past frames keep the birth, and drop today's mark:
 * the ledger does not store that day's price here.
 */
export function bodiesAt(bodies: readonly FieldBody[], atMs: number | null, latest: boolean): FieldBody[] {
  const present = bodies.filter((body) => {
    if (latest) return body.life === 'live';
    if (!body.openedAt || atMs === null) return false;
    const open = Date.parse(body.openedAt);
    if (!Number.isFinite(open) || open > atMs) return false;
    if (body.life === 'closed') {
      if (!body.closedAt) return false;
      const close = Date.parse(body.closedAt);
      return Number.isFinite(close) && close > atMs;
    }
    return true;
  });
  if (latest) return present;
  return present.map((body) => ({
    ...body,
    radius: 0.62,
    kind: 'unmarked',
    hue: 'unmarked',
    mark: null,
    pnl: null,
    changePct: null,
    value: null,
    size: 0.38,
  }));
}

/**
 * Book day P/L as a fraction of NAV. Null when either figure is missing.
 * This is the book's breath, not a per-lot day move. Lots do not store one.
 */
export function bookBreath(dayPnl: number | null, nav: number | null): number | null {
  if (dayPnl === null || nav === null || !(nav > 0) || !Number.isFinite(dayPnl)) return null;
  return Math.min(Math.abs(dayPnl) / nav, 0.25);
}

export type FieldSpark = { id: string; radius: number; angle: number };

/**
 * Stored fill prices, placed by the same stop rule as the body.
 * One fill is not a path. A missing line cannot place a price.
 */
export function fieldSparks(
  bodies: readonly FieldBody[],
  fills: readonly { symbol: string; price: number | null; at: string }[],
): FieldSpark[] {
  const bySymbol = new Map<string, { price: number; at: string }[]>();
  for (const fill of fills) {
    if (fill.price === null || !(fill.price > 0) || !Number.isFinite(fill.price) || !fill.symbol) continue;
    const rows = bySymbol.get(fill.symbol) ?? [];
    rows.push({ price: fill.price, at: fill.at });
    bySymbol.set(fill.symbol, rows);
  }
  const sparks: FieldSpark[] = [];
  for (const body of bodies) {
    if (body.life !== 'live' || body.line === null) continue;
    const rows = (bySymbol.get(body.symbol) ?? [])
      .filter((row) => typeof row.at === 'string' && Number.isFinite(Date.parse(row.at)))
      .sort((a, b) => a.at.localeCompare(b.at) || a.price - b.price)
      .slice(-6);
    if (rows.length < 2) continue;
    rows.forEach((row, index) => {
      const place = fieldPlacement(row.price, body.line);
      if (place.kind === 'unmarked') return;
      const spread = (index - (rows.length - 1) / 2) * 0.045;
      sparks.push({ id: body.id, radius: place.radius, angle: body.angle + spread });
    });
  }
  return sparks;
}
