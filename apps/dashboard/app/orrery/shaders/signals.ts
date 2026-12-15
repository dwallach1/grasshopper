import { ORRERY_BUDGET, type OrreryRendererKind } from './tokens';

export type BookOutcome = 'gain' | 'loss' | 'flat';
export type StarFill = 'solid' | 'hollow';
export type MoveDirection = 'up' | 'down' | 'level';

/**
 * Embers exist only while the name is still outside the stop and within
 * `emberGap` of it. A null gap is missing data, not a far name.
 * A negative gap has already crossed; that is a breach ripple, not a trail.
 */
export function emberVisible(gapToStop: number | null, emberGap: number): boolean {
  if (gapToStop === null || !Number.isFinite(gapToStop) || !Number.isFinite(emberGap)) return false;
  if (!(emberGap >= 0)) return false;
  return gapToStop >= 0 && gapToStop <= emberGap;
}

/**
 * 0 when the name is farther than `alertGap` from the stop, or the gap is missing.
 * 1 when the name is on the line. Linear between.
 */
export function horizonAlert(gapToStop: number | null, alertGap: number): number {
  if (gapToStop === null || !Number.isFinite(gapToStop) || !Number.isFinite(alertGap)) return 0;
  if (!(alertGap > 0) || gapToStop < 0 || gapToStop > alertGap) return 0;
  return 1 - gapToStop / alertGap;
}

/**
 * Brightness of a closed trade. `realizedReturn` is a fraction (0.18 = +18%).
 * Floor is the brightness at a zero return. Magnitude, not sign, sets brightness.
 */
export function memoryBrightness(
  realizedReturn: number,
  floor: number,
  perUnit: number,
  cap: number,
): number {
  if (!Number.isFinite(realizedReturn) || !Number.isFinite(floor) || !Number.isFinite(perUnit)) {
    return 0;
  }
  const lit = floor + Math.abs(realizedReturn) * perUnit;
  if (!Number.isFinite(lit)) return 0;
  const limited = Number.isFinite(cap) ? Math.min(cap, lit) : lit;
  return Math.max(0, limited);
}

/** Loss is a hollow downward mark. Gain is a solid upward mark. Flat is solid and level. */
export function outcomeFill(outcome: BookOutcome): StarFill {
  return outcome === 'loss' ? 'hollow' : 'solid';
}

export function outcomeDirection(outcome: BookOutcome): MoveDirection {
  if (outcome === 'gain') return 'up';
  if (outcome === 'loss') return 'down';
  return 'level';
}

/**
 * Atmosphere period. Null day change does not invent a pulse rate.
 * Larger |day change| shortens the resting period.
 */
export function breathePeriod(
  dayChange: number | null,
  restPeriodSeconds: number,
  changeScale: number,
): number | null {
  if (dayChange === null || !Number.isFinite(dayChange)) return null;
  if (!(restPeriodSeconds > 0) || !Number.isFinite(changeScale)) return null;
  const speed = 1 + Math.abs(dayChange) * changeScale;
  if (!(speed > 0)) return null;
  return restPeriodSeconds / speed;
}

/** Sine sample in -1..1. A null period (missing day change, or reduced motion) rests at 0. */
export function breatheSample(timeSeconds: number, periodSeconds: number | null): number {
  if (periodSeconds === null || !(periodSeconds > 0) || !Number.isFinite(timeSeconds)) return 0;
  return Math.sin((timeSeconds / periodSeconds) * Math.PI * 2);
}

function bezierComponent(t: number, p1: number, p2: number): number {
  const c = 3 * p1;
  const d = 3 * (p2 - p1) - c;
  const e = 1 - c - d;
  return ((e * t + d) * t + c) * t;
}

function bezierDerivative(t: number, p1: number, p2: number): number {
  return (
    3 * p1 * (1 - t) * (1 - t) +
    6 * (p2 - p1) * (1 - t) * t +
    3 * (1 - p2) * t * t
  );
}

/** Y of a unit cubic bezier at progress `t`. Endpoints are 0 and 1. */
export function sampleCubicBezier(t: number, x1: number, y1: number, x2: number, y2: number): number {
  if (!Number.isFinite(t)) return 0;
  const target = Math.min(1, Math.max(0, t));
  if (target === 0 || target === 1) return target;
  let u = target;
  for (let i = 0; i < 6; i += 1) {
    const slope = bezierDerivative(u, x1, x2);
    if (Math.abs(slope) < 1e-6) break;
    u = Math.min(1, Math.max(0, u - (bezierComponent(u, x1, x2) - target) / slope));
  }
  return bezierComponent(u, y1, y2);
}

export function clampCount(requested: number, cap: number): number {
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  if (!Number.isFinite(cap) || cap <= 0) return 0;
  return Math.min(Math.floor(requested), Math.floor(cap));
}

/** Backend cap, then the effect's own ceiling. First Light on WebGL2 stops at 30k. */
export function particleCeiling(kind: OrreryRendererKind, effectCeiling: number): number {
  const backend = kind === 'webgpu' ? ORRERY_BUDGET.particlesWebgpu : ORRERY_BUDGET.particlesWebgl2;
  return clampCount(effectCeiling, backend);
}

export interface ParticleGrid {
  width: number;
  height: number;
  count: number;
}

/**
 * Smallest grid that covers `requested` without passing `cap` or `edge`.
 * Count may be a few texels under the request so the simulation stays in budget.
 */
export function fitParticleGrid(requested: number, cap: number, edge: number): ParticleGrid {
  const limited = clampCount(requested, cap);
  if (limited === 0 || !Number.isFinite(edge) || edge < 1) return { width: 0, height: 0, count: 0 };
  const maxEdge = Math.floor(edge);
  let width = Math.min(maxEdge, Math.ceil(Math.sqrt(limited)));
  let height = Math.min(maxEdge, Math.ceil(limited / width));
  while (width * height > limited && height > 1) height -= 1;
  while (width * height > limited && width > 1) width -= 1;
  return { width, height, count: width * height };
}

export function textureByteCount(width: number, height: number, bytesPerTexel: number): number {
  if (width <= 0 || height <= 0 || bytesPerTexel <= 0) return 0;
  return width * height * bytesPerTexel;
}

export interface TextureEdge {
  width: number;
  height: number;
}

export function fitTextureEdge(width: number, height: number, edge: number): TextureEdge {
  if (!(width > 0) || !(height > 0) || !(edge > 0)) return { width: 0, height: 0 };
  const limit = Math.floor(edge);
  const scale = Math.min(1, limit / width, limit / height);
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/** Deterministic unit interval. Used by galleries and tests, not by live marks. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function reducedMotionActive(forced: boolean, osPreference: boolean): boolean {
  return forced || osPreference;
}
