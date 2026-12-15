/**
 * "Since you looked": a client-side last-look snapshot (localStorage, no table).
 * A look stores only values the home already showed, each one a stored ledger
 * value at that instant. The diff compares two stored values; it never fills a
 * gap. A value missing on either side is left out, not treated as 0.
 */
import * as z from 'zod';

import type { HomeModel, RatchetStage } from './types';
import { isForbiddenTradeSymbol } from './voice-guard';

export const LOOK_KEY = 'orrery-v2-look';
const LOOK_VERSION = 1;

export type LookLot = {
  readonly symbol: string;
  readonly lotId: string;
  readonly line: number | null;
  readonly distance: number | null;
  readonly stage: RatchetStage | null;
};

export type Look = {
  readonly v: number;
  /** When this browser last had the page in front of it. */
  readonly at: string;
  /** generated_at of the bundle it was looking at. */
  readonly generatedAt: string | null;
  readonly nav: number | null;
  readonly lots: readonly LookLot[];
};

export type LineMove = { readonly symbol: string; readonly from: number; readonly to: number };
export type StageMove = { readonly symbol: string; readonly from: RatchetStage | null; readonly to: RatchetStage | null };

export type LookDiff = {
  readonly at: string;
  /** NAV now minus NAV at the last look. Null when either side was not stored. */
  readonly navDelta: number | null;
  readonly opened: readonly string[];
  readonly closed: readonly string[];
  readonly lines: readonly LineMove[];
  readonly stages: readonly StageMove[];
  /** Lots that went from above their line to under it (or back) since the last look. */
  readonly crossed: readonly { readonly symbol: string; readonly under: boolean }[];
  readonly empty: boolean;
};

export function lookOf(home: HomeModel, at: string): Look {
  return {
    v: LOOK_VERSION,
    at,
    generatedAt: home.generatedAt,
    nav: home.nav.value,
    lots: home.lots
      .filter((lot) => !isForbiddenTradeSymbol(lot.symbol))
      .map((lot) => ({
        symbol: lot.symbol,
        lotId: lot.lotId,
        line: lot.line.value,
        distance: lot.distancePct.value,
        stage: lot.stage.value,
      })),
  };
}

const Finite = z.number().nullable().catch(null);

const LookLotSchema = z.object({
  symbol: z.string(),
  lotId: z.string(),
  line: Finite,
  distance: Finite,
  stage: z.enum(['none', 'cost', 'trail', 'half_sold']).nullable().catch(null),
});

const LookSchema = z.object({
  v: z.literal(LOOK_VERSION),
  at: z.string().refine((at) => Number.isFinite(Date.parse(at))),
  generatedAt: z.string().nullable().catch(null),
  nav: Finite,
  // one bad lot is dropped, it does not void the look
  lots: z
    .array(z.unknown())
    .catch([])
    .transform((items) => items.flatMap((item) => {
      const lot = LookLotSchema.safeParse(item);
      return lot.success ? [lot.data] : [];
    })),
});

/** Null for anything that is not a look this code wrote. Loaded lazily (LiveHome), so Zod stays out of first paint. */
export function parseLook(text: string | null): Look | null {
  if (text === null || text === '') return null;
  try {
    const parsed = LookSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function diffLook(previous: Look | null, home: HomeModel): LookDiff | null {
  if (previous === null) return null;
  const now = lookOf(home, previous.at);
  const before = new Map(previous.lots.map((lot) => [lot.lotId, lot]));
  const after = new Map(now.lots.map((lot) => [lot.lotId, lot]));
  const opened = now.lots.filter((lot) => !before.has(lot.lotId)).map((lot) => lot.symbol);
  const closed = previous.lots.filter((lot) => !after.has(lot.lotId)).map((lot) => lot.symbol);
  const lines: LineMove[] = [];
  const stages: StageMove[] = [];
  const crossed: { symbol: string; under: boolean }[] = [];
  for (const lot of now.lots) {
    const prior = before.get(lot.lotId);
    if (prior === undefined) continue;
    if (prior.line !== null && lot.line !== null && Math.abs(prior.line - lot.line) >= 0.005) {
      lines.push({ symbol: lot.symbol, from: prior.line, to: lot.line });
    }
    if (prior.stage !== null && lot.stage !== null && prior.stage !== lot.stage) {
      stages.push({ symbol: lot.symbol, from: prior.stage, to: lot.stage });
    }
    if (prior.distance !== null && lot.distance !== null && (prior.distance < 0) !== (lot.distance < 0)) {
      crossed.push({ symbol: lot.symbol, under: lot.distance < 0 });
    }
  }
  const navDelta = previous.nav !== null && now.nav !== null && previous.generatedAt !== now.generatedAt
    ? Math.round((now.nav - previous.nav) * 100) / 100
    : null;
  const empty = (navDelta === null || navDelta === 0) && opened.length === 0 && closed.length === 0
    && lines.length === 0 && stages.length === 0 && crossed.length === 0;
  return { at: previous.at, navDelta, opened, closed, lines, stages, crossed, empty };
}
