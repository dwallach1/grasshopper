import type { HistoryPoint } from './model';

/**
 * Pure geometry for the lot thread: one lot's distance to its line, session by
 * session, with the line as the water. Height uses the Waterline's own log
 * scale, h = H · log1p(d) / log1p(dMax), so the near-line band gets the most
 * pixels and the line is always inside the picture (it is the floor, not an
 * axis that can be cropped away).
 */

export type Tone = 'lumen' | 'neutral' | 'ember' | 'hot' | 'signal';

export type ThreadBox = { readonly width: number; readonly height: number; readonly wide: boolean };

export type ThreadPoint = {
  readonly index: number;
  readonly session: string;
  readonly x: number;
  readonly y: number | null;
  readonly d: number | null;
  readonly lowY: number | null;
  readonly highY: number | null;
  readonly lowD: number | null;
  readonly tone: Tone;
  readonly lineMoved: boolean;
  readonly line: number | null;
};

export type ThreadGeometry = {
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly waterY: number;
  readonly left: number;
  readonly right: number;
  readonly dMax: number;
  readonly below: number;
  readonly points: readonly ThreadPoint[];
  /** SVG path data, broken where a session has no stored distance. */
  readonly paths: readonly string[];
  readonly reflections: readonly string[];
  readonly grid: readonly { readonly d: number; readonly y: number }[];
  /** Runs of sessions with no stored distance, merged so one hatch and one label covers each run. */
  readonly gaps: readonly { readonly x0: number; readonly x1: number; readonly from: string; readonly to: string }[];
  /** Line moves that get a price label: not the last session (the water label owns today's line), at least 72px apart. */
  readonly moves: readonly ThreadPoint[];
  readonly tip: ThreadPoint | null;
};

export function toneOf(d: number | null): Tone {
  if (d === null) return 'neutral';
  if (d < 0) return 'signal';
  if (d < 1) return 'hot';
  if (d < 2) return 'ember';
  if (d < 5) return 'neutral';
  return 'lumen';
}

const GRID = [1, 2, 5, 10, 20] as const;

export function threadGeometry(history: readonly HistoryPoint[], box: ThreadBox, extra: readonly number[] = []): ThreadGeometry {
  const { width, height, wide } = box;
  const top = wide ? 36 : 28;
  const waterY = Math.round(height * (wide ? 0.7 : 0.68));
  const left = wide ? 64 : 44;
  const right = wide ? 132 : 84;
  let peak = 4;
  for (const point of history) {
    for (const d of [point.distance.value, point.highDistance]) {
      if (d !== null && d > peak) peak = d;
    }
  }
  for (const d of extra) if (d > peak) peak = d;
  const dMax = peak * 1.12;
  const scale = Math.log1p(dMax);
  const above = waterY - top;
  const below = height - waterY - (wide ? 44 : 40);
  const y = (d: number): number => {
    if (d >= 0) return waterY - (above * Math.log1p(d)) / scale;
    return waterY + Math.min(below, (below * Math.log1p(-d)) / scale);
  };
  const n = history.length;
  const span = width - left - right;
  const x = (index: number): number => (n <= 1 ? left + span : left + (span * index) / (n - 1));
  const points: ThreadPoint[] = history.map((point, index) => {
    const d = point.distance.value;
    return {
      index,
      session: point.session,
      x: x(index),
      y: d === null ? null : y(d),
      d,
      lowY: point.lowDistance === null ? null : y(point.lowDistance),
      highY: point.highDistance === null ? null : y(point.highDistance),
      lowD: point.lowDistance,
      tone: toneOf(d),
      lineMoved: point.lineMoved,
      line: point.line.value,
    };
  });
  const paths: string[] = [];
  const reflections: string[] = [];
  let current: ThreadPoint[] = [];
  const flush = () => {
    if (current.length > 1) {
      paths.push(current.map((point, index) => (index === 0 ? 'M' : 'L') + point.x.toFixed(2) + ' ' + (point.y ?? 0).toFixed(2)).join(' '));
      reflections.push(current.map((point, index) => (index === 0 ? 'M' : 'L') + point.x.toFixed(2) + ' ' + (waterY + (waterY - (point.y ?? 0)) * 0.55).toFixed(2)).join(' '));
    }
    current = [];
  };
  for (const point of points) {
    if (point.y === null) flush();
    else current.push(point);
  }
  flush();
  const grid = GRID.filter((d) => d <= dMax * 0.98).map((d) => ({ d, y: y(d) }));
  let tip: ThreadPoint | null = null;
  for (const point of points) if (point.y !== null) tip = point;
  const pitch = n <= 1 ? 24 : span / (n - 1);
  const half = Math.min(10, Math.max(4, pitch / 2 - 1));
  const gaps: { x0: number; x1: number; from: string; to: string }[] = [];
  for (const point of points) {
    if (point.y !== null) continue;
    const prior = gaps.at(-1);
    const previous = points[point.index - 1];
    if (prior !== undefined && previous !== undefined && previous.y === null) {
      prior.x1 = point.x + half;
      prior.to = point.session;
    } else {
      gaps.push({ x0: point.x - half, x1: point.x + half, from: point.session, to: point.session });
    }
  }
  const moves: ThreadPoint[] = [];
  const lastIndex = n - 1;
  for (const point of points) {
    if (!point.lineMoved || point.line === null || point.index === lastIndex) continue;
    const prior = moves.at(-1);
    if (prior !== undefined && point.x - prior.x < 72) continue;
    moves.push(point);
  }
  return { width, height, top, waterY, left, right, dMax, below, points, paths, reflections, grid, gaps, moves, tip };
}

/** y for an extra level (a cost tick, a live line) on the same scale. */
export function levelY(geometry: ThreadGeometry, d: number): number {
  const scale = Math.log1p(geometry.dMax);
  const above = geometry.waterY - geometry.top;
  const below = geometry.below;
  if (d >= 0) return geometry.waterY - (above * Math.log1p(d)) / scale;
  return geometry.waterY + Math.min(below, (below * Math.log1p(-d)) / scale);
}
