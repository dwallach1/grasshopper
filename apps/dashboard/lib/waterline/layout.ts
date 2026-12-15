/**
 * WATERLINE layout (WS2). Pure: no DOM, no WebGL.
 *
 * One function turns the stored strands into everything the picture needs:
 * slot order, filament geometry, tip temperature, and the label grid. The
 * shader, the 2D fallback, the HTML labels, the a11y table and the tests all
 * read the same output, so they cannot disagree.
 *
 * Every value here comes from a WaterlineStrand. Nothing is interpolated or
 * invented: a null distance stays "no signal" and draws no filament.
 */
import type { RatchetStage, WaterlineInput, WaterlineStrand } from '../desk-v2/types';

/** The most strands the shader takes (uniform arrays are sized 16). */
export const MAX_STRANDS = 16;
/** d >= CLAMP_PCT pins to full height and shows a chevron cap. */
export const CLAMP_PCT = 12;

const FORBIDDEN = new Set(['PLTR']);

export type Temperature = 'lumen' | 'neutral' | 'ember' | 'ember-hot' | 'signal' | 'none';

export type WaterlineBox = {
  readonly width: number;
  readonly height: number;
};

export type LabelRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly row: number;
};

export type WaterlineSlot = {
  readonly index: number;
  readonly strand: WaterlineStrand;
  readonly symbol: string;
  /** Filament x centre, CSS px from the box's left edge. */
  readonly x: number;
  /** Signed height in CSS px. Positive rises above the line, negative is under water. 0 for no signal. */
  readonly tip: number;
  /** Yesterday's close against the same line, same units as tip. Null when not stored. */
  readonly prev: number | null;
  /** Average cost against the line, same units as tip. Null when not stored. */
  readonly cost: number | null;
  readonly clamped: boolean;
  /** Core width in CSS px, from book weight. */
  readonly core: number;
  readonly temperature: Temperature;
  /** True only when the tip is under 1% from its line (the one thing allowed to breathe). */
  readonly breathes: boolean;
  readonly stage: RatchetStage | null;
  readonly gateDays: number | null;
  readonly earningsSeat: boolean;
  readonly lockedProfit: boolean;
  readonly distanceText: string;
  readonly label: LabelRect;
};

export type WaterlineLayout = {
  readonly width: number;
  readonly height: number;
  /** Height of the picture (air + water). Labels sit below it. */
  readonly sceneHeight: number;
  /** y of the waterline, CSS px from the top. */
  readonly lineY: number;
  /** Tallest a filament may rise, CSS px. */
  readonly air: number;
  /** Deepest a sunk filament or reflection may go, CSS px. */
  readonly depth: number;
  readonly pitch: number;
  readonly rows: number;
  readonly labelTop: number;
  readonly labelRowHeight: number;
  readonly slots: readonly WaterlineSlot[];
  readonly dropped: readonly string[];
  readonly summary: string;
};

/** Grid typography: 11px Geist Mono, +0.06em tracking. */
export const LABEL_CHAR_PX = 7.3;
export const LABEL_LINE_PX = 14;
const LABEL_GAP = 4;
const LABEL_PAD = 2;
const EDGE = 12;

/** h = H · log1p(d / 1%) / log1p(12). Exact; the tests hold it to this. */
export function heightFor(distancePct: number, air: number): number {
  const d = Math.min(Math.abs(distancePct), CLAMP_PCT);
  const h = (air * Math.log1p(d)) / Math.log1p(CLAMP_PCT);
  return distancePct < 0 ? -h : h;
}

export function temperatureOf(distancePct: number | null): Temperature {
  if (distancePct === null) return 'none';
  if (distancePct < 0) return 'signal';
  if (distancePct < 1) return 'ember-hot';
  if (distancePct < 2) return 'ember';
  if (distancePct < 5) return 'neutral';
  return 'lumen';
}

/** "0.62", "12.0+" for clamped, "−0.40" under water. Two decimals, as stored. */
export function distanceText(distancePct: number | null): string {
  if (distancePct === null) return 'no signal';
  const magnitude = Math.abs(distancePct).toFixed(2);
  return distancePct < 0 ? '\u2212' + magnitude : magnitude;
}

/** Nearest the line first; no signal last; ties by symbol. */
export function orderStrands(input: WaterlineInput): WaterlineStrand[] {
  return [...input].sort((left, right) => {
    const a = left.distancePct;
    const b = right.distancePct;
    if (a === null && b === null) return left.symbol.localeCompare(right.symbol);
    if (a === null) return 1;
    if (b === null) return -1;
    if (a !== b) return a - b;
    return left.symbol.localeCompare(right.symbol);
  });
}

function coreWidth(weight: number | null): number {
  if (weight === null || !Number.isFinite(weight) || weight <= 0) return 0.6;
  // 0 → 0.6px, 15% of NAV or more → 2.2px. Fine filaments, never tubes.
  return 0.6 + 1.6 * (Math.min(weight, 0.15) / 0.15);
}

function labelCharacters(strand: WaterlineStrand): number {
  const gate = strand.gateDays === null ? 0 : String(strand.gateDays).length + 2;
  return Math.max(strand.symbol.length, distanceText(strand.distancePct).length, gate);
}

type Grid = { rows: number; pad: number; pitch: number; labelWidth: number };

/**
 * Smallest number of staggered label rows that gives every label its width.
 * Labels in a row are rows·pitch apart, and the side padding is wide enough that
 * the first and last label never leave the box.
 */
function gridFor(count: number, width: number, minLabel: number): Grid {
  for (let rows = 1; rows <= 6; rows += 1) {
    const span = rows > 1 ? rows - 1 : 0;
    // An empty book has count 0 and span 0: 0/0 made pad NaN, so every row test failed and the
    // grid fell through to six rows, which shrank the scene. An empty grid is one row.
    const share = count + span === 0 ? 0 : (span * (width - 2 * EDGE)) / (2 * (count + span));
    const pad = EDGE + share;
    const pitch = (width - 2 * pad) / Math.max(count, 1);
    const labelWidth = Math.min(rows * pitch - LABEL_GAP, Math.max(minLabel, pitch - LABEL_GAP));
    if (labelWidth >= minLabel || rows === 6) return { rows, pad, pitch, labelWidth };
  }
  const pitch = (width - 2 * EDGE) / Math.max(count, 1);
  return { rows: 6, pad: EDGE, pitch, labelWidth: pitch };
}

/** Symbol, distance, gate. */
export const RESERVED_LABEL_LINES = 3;

export function labelLines(strand: WaterlineStrand): number {
  return strand.gateDays === null ? 2 : 3;
}

export function layout(input: WaterlineInput, box: WaterlineBox): WaterlineLayout {
  const width = Math.max(1, box.width);
  const allowed = orderStrands(input).filter((strand) => !FORBIDDEN.has(strand.symbol.toUpperCase()));
  const kept = allowed.slice(0, MAX_STRANDS);
  const dropped = allowed.slice(MAX_STRANDS).map((strand) => strand.symbol);
  const count = kept.length;

  const minLabel = kept.reduce((most, strand) => Math.max(most, labelCharacters(strand) * LABEL_CHAR_PX + LABEL_PAD), 0);
  const grid = gridFor(count, width, minLabel);
  // Every row reserves the gate line, whether or not a lot has a gate today, so the horizon
  // sits at the same height for an empty book, a book without earnings, and a full one.
  const lines = RESERVED_LABEL_LINES;
  const labelRowHeight = lines * LABEL_LINE_PX + 6;
  const labelBlock = grid.rows * labelRowHeight;

  const sceneHeight = Math.max(120, box.height - labelBlock - 8);
  const anySunk = kept.some((strand) => strand.distancePct !== null && strand.distancePct < 0);
  const waterShare = anySunk ? 0.36 : 0.26;
  const lineY = Math.round(sceneHeight * (1 - waterShare));
  const air = lineY - 30;
  const depth = sceneHeight - lineY - 10;
  const labelTop = sceneHeight + 8;

  const slots: WaterlineSlot[] = kept.map((strand, index) => {
    const x = grid.pad + grid.pitch * (index + 0.5);
    const d = strand.distancePct;
    const scale = (value: number) => heightFor(value, value < 0 ? depth * 0.8 : air);
    const row = grid.rows > 1 ? index % grid.rows : 0;
    const label: LabelRect = {
      x: x - grid.labelWidth / 2,
      y: labelTop + row * labelRowHeight,
      width: grid.labelWidth,
      height: labelLines(strand) * LABEL_LINE_PX,
      row,
    };
    return {
      index,
      strand,
      symbol: strand.symbol,
      x,
      tip: d === null ? 0 : scale(d),
      prev: strand.prevDistancePct === null || d === null ? null : scale(strand.prevDistancePct),
      cost: strand.costPct === null || d === null ? null : scale(strand.costPct),
      clamped: d !== null && Math.abs(d) >= CLAMP_PCT,
      core: coreWidth(strand.weight),
      temperature: temperatureOf(d),
      breathes: d !== null && d >= 0 && d < 1,
      stage: strand.stage,
      gateDays: strand.gateDays,
      earningsSeat: strand.earningsSeat,
      lockedProfit: strand.lockedProfit,
      distanceText: distanceText(d),
      label,
    };
  });

  const height = labelTop + labelBlock;
  return {
    width,
    height,
    sceneHeight,
    lineY,
    air,
    depth,
    pitch: grid.pitch,
    rows: grid.rows,
    labelTop,
    labelRowHeight,
    slots,
    dropped,
    summary: summaryOf(slots),
  };
}

export function summaryOf(slots: readonly WaterlineSlot[]): string {
  const live = slots.filter((slot) => slot.strand.distancePct !== null);
  const silent = slots.length - live.length;
  if (slots.length === 0) return 'No open lots.';
  const parts = [slots.length === 1 ? '1 lot.' : slots.length + ' lots.'];
  const sunk = live.filter((slot) => (slot.strand.distancePct ?? 0) < 0);
  if (sunk.length > 0) parts.push(sunk.map((slot) => slot.symbol).join(', ') + ' under its line.');
  const first = live[0];
  const last = live[live.length - 1];
  if (first !== undefined) {
    parts.push('Nearest ' + first.symbol + ', ' + describe(first) + '.');
  }
  if (last !== undefined && last !== first) {
    parts.push('Farthest ' + last.symbol + ', ' + describe(last) + '.');
  }
  if (silent > 0) parts.push(silent + ' with no signal.');
  return parts.join(' ');
}

function describe(slot: WaterlineSlot): string {
  const d = slot.strand.distancePct ?? 0;
  return d < 0
    ? Math.abs(d).toFixed(2) + '% below its line'
    : d.toFixed(2) + '% above its line';
}

export function rectsIntersect(a: LabelRect, b: LabelRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
