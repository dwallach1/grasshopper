/**
 * Oracle layout for the review plate.
 * TODO(WS2): when `lib/waterline/layout.ts` lands, grade that function
 * against this one. The formula is UX_BIBLE_V2 §3.1:
 * h = H · log1p(d / 1%) / log1p(12), and d ≥ 12% clamps.
 */

import type { RatchetStage, TipTemp } from './traced';
import { tipTemp } from './traced';

export const DISTANCE_CAP = 12;
export const CORE_MIN_PX = 1.5;
export const CORE_MAX_PX = 4;

export type SeaBox = {
  width: number;
  height: number;
  lineY: number;
  labelTop: number;
  inset: number;
};

export type StrandInput = {
  symbol: string;
  distancePct: number | null;
  prevDistancePct: number | null;
  weight: number | null;
  stage: RatchetStage | null;
  gateDays: number | null;
  gateSeat: boolean | null;
  costDistancePct: number | null;
};

export type PlacedLabel = {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
};

export type PlacedStrand = {
  symbol: string;
  slot: number;
  x: number;
  tipY: number;
  prevY: number | null;
  costY: number | null;
  widthPx: number;
  temp: TipTemp;
  capped: boolean;
  under: boolean;
  missing: boolean;
  stage: RatchetStage | null;
  gateDays: number | null;
  gateSeat: boolean | null;
  ticker: PlacedLabel;
  percent: PlacedLabel;
};

export type WaterlineLayout = {
  box: SeaBox;
  rows: 1 | 2;
  strands: readonly PlacedStrand[];
};

/** Fraction of the air column. 0 on the line, 1 at a 12% clamp. */
export function logAir(distancePct: number): number {
  const magnitude = Math.min(DISTANCE_CAP, Math.abs(distancePct));
  return Math.log1p(magnitude) / Math.log1p(DISTANCE_CAP);
}

export function coreWidth(weight: number | null, lightest: number, heaviest: number): number {
  if (weight === null || !(weight > 0)) return CORE_MIN_PX;
  if (!(heaviest > lightest)) return (CORE_MIN_PX + CORE_MAX_PX) / 2;
  const span = (weight - lightest) / (heaviest - lightest);
  const clamped = Math.min(1, Math.max(0, span));
  return CORE_MIN_PX + clamped * (CORE_MAX_PX - CORE_MIN_PX);
}

/** Mono 11px, about 0.62em per glyph. Used only to decide when a row must wrap. */
export function tickerWidth(symbol: string): number {
  return symbol.length * 11 * 0.62;
}

function byDistance(left: StrandInput, right: StrandInput): number {
  if (left.distancePct === null && right.distancePct === null) return left.symbol.localeCompare(right.symbol);
  if (left.distancePct === null) return 1;
  if (right.distancePct === null) return -1;
  if (left.distancePct !== right.distancePct) return left.distancePct - right.distancePct;
  return left.symbol.localeCompare(right.symbol);
}

function yFor(distancePct: number, lineY: number, air: number): number {
  const rise = air * logAir(distancePct);
  if (distancePct < 0) return lineY + rise;
  return lineY - rise;
}

export function rectsIntersect(left: PlacedLabel, right: PlacedLabel): boolean {
  return left.x < right.x + right.w && left.x + left.w > right.x && left.y < right.y + right.h && left.y + left.h > right.y;
}

/**
 * Nearest-to-line is slot 0. Labels sit in equal columns and wrap to two
 * rows when a ticker would be wider than its column.
 */
export function layoutWaterline(input: readonly StrandInput[], box: SeaBox): WaterlineLayout {
  const ordered = [...input].sort(byDistance);
  const count = ordered.length;
  const air = Math.max(0, box.lineY - 12);
  const weights = ordered.map((strand) => strand.weight).filter((weight): weight is number => weight !== null && weight > 0);
  const lightest = weights.length === 0 ? 0 : Math.min(...weights);
  const heaviest = weights.length === 0 ? 0 : Math.max(...weights);
  const inner = Math.max(0, box.width - box.inset * 2);
  const onePitch = count === 0 ? inner : inner / count;
  const widest = ordered.reduce((best, strand) => Math.max(best, tickerWidth(strand.symbol)), 0);
  const rows: 1 | 2 = count > 1 && widest > onePitch - 6 ? 2 : 1;
  const columns = rows === 2 ? Math.ceil(count / 2) : Math.max(count, 1);
  const pitch = inner / columns;
  const labelW = Math.max(0, pitch - 4);

  const strands = ordered.map((strand, index) => {
    const row = rows === 2 && index >= columns ? 1 : 0;
    const column = rows === 2 && index >= columns ? index - columns : index;
    const x = box.inset + column * pitch + pitch / 2;
    const missing = strand.distancePct === null;
    const distance = strand.distancePct ?? 0;
    const capped = strand.distancePct !== null && strand.distancePct >= DISTANCE_CAP;
    const tipY = missing ? box.lineY : yFor(capped ? DISTANCE_CAP : distance, box.lineY, air);
    const prevY =
      strand.prevDistancePct === null ? null : yFor(strand.prevDistancePct, box.lineY, air);
    const costY =
      strand.costDistancePct === null ? null : yFor(strand.costDistancePct, box.lineY, air);
    const tickerY = box.labelTop + row * 30;
    const ticker: PlacedLabel = {
      x: x - labelW / 2,
      y: tickerY,
      w: labelW,
      h: 14,
      text: strand.symbol,
    };
    const percent: PlacedLabel = {
      x: ticker.x,
      y: tickerY + 14,
      w: labelW,
      h: 14,
      text: strand.distancePct === null ? 'no signal' : strand.distancePct.toFixed(2),
    };
    return {
      symbol: strand.symbol,
      slot: index,
      x,
      tipY,
      prevY,
      costY,
      widthPx: coreWidth(strand.weight, lightest, heaviest),
      temp: tipTemp(strand.distancePct),
      capped,
      under: strand.distancePct !== null && strand.distancePct < 0,
      missing,
      stage: strand.stage,
      gateDays: strand.gateDays,
      gateSeat: strand.gateSeat,
      ticker,
      percent,
    };
  });

  return { box, rows, strands };
}

export function labelsOverlap(layout: WaterlineLayout): boolean {
  const labels = layout.strands.flatMap((strand) => [strand.ticker, strand.percent]);
  for (let i = 0; i < labels.length; i += 1) {
    for (let j = i + 1; j < labels.length; j += 1) {
      const left = labels[i];
      const right = labels[j];
      if (left === undefined || right === undefined) continue;
      if (rectsIntersect(left, right)) return true;
    }
  }
  return false;
}
