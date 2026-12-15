/**
 * Six rungs of the ladder. Pinch distance is continuous.
 * The named level is whichever rung that distance is closest to.
 */

export const LADDER_LEVELS = ['galaxy', 'system', 'planet', 'day', 'fill', 'row'] as const;

export type LadderLevel = (typeof LADDER_LEVELS)[number];

/** Camera distance for each rung. Galaxy is farthest. Row is the ledger. */
export const LADDER_DISTANCE = {
  galaxy: 16,
  system: 7.2,
  planet: 2.7,
  day: 1.25,
  fill: 0.64,
  row: 0.34,
} as const satisfies Record<LadderLevel, number>;

/** Camera flights. Reduced motion cuts instead of flying. */
export const CAMERA_FLIGHT_MS = 1100;
export const CAMERA_CUT_MS = 0;
/** Label cross-fade. Stays under the 600ms level-change budget. */
export const LEVEL_FADE_MS = 420;

const MIN_DISTANCE = LADDER_DISTANCE.row;
const MAX_DISTANCE = LADDER_DISTANCE.galaxy;

export function ladderIndex(level: LadderLevel): number {
  return LADDER_LEVELS.indexOf(level);
}

export function distanceForLevel(level: LadderLevel): number {
  return LADDER_DISTANCE[level];
}

export function clampDistance(distance: number): number {
  if (!Number.isFinite(distance)) return MAX_DISTANCE;
  return Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance));
}

/** Pinch scale above 1 moves closer. Scale is current span over the span at the gesture start. */
export function distanceAfterPinch(distance: number, scale: number): number {
  if (!(scale > 0) || !Number.isFinite(scale)) return clampDistance(distance);
  return clampDistance(distance / scale);
}

/** Scroll down (positive deltaY) steps back. */
export function distanceAfterWheel(distance: number, deltaY: number): number {
  if (!Number.isFinite(deltaY)) return clampDistance(distance);
  return clampDistance(distance * Math.exp(deltaY * 0.0016));
}

export function levelForDistance(distance: number): LadderLevel {
  const clamped = clampDistance(distance);
  let best: LadderLevel = 'galaxy';
  let gap = Number.POSITIVE_INFINITY;
  for (const level of LADDER_LEVELS) {
    const next = Math.abs(LADDER_DISTANCE[level] - clamped);
    if (next < gap) {
      gap = next;
      best = level;
    }
  }
  return best;
}

export function stepLevel(level: LadderLevel, delta: -1 | 1): LadderLevel {
  const index = Math.min(LADDER_LEVELS.length - 1, Math.max(0, ladderIndex(level) + delta));
  return LADDER_LEVELS[index] ?? 'galaxy';
}

export function flightDuration(reducedMotion: boolean): number {
  return reducedMotion ? CAMERA_CUT_MS : CAMERA_FLIGHT_MS;
}

function bezierComponent(t: number, p1: number, p2: number): number {
  const u = 1 - t;
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
}

function bezierDerivative(t: number, p1: number, p2: number): number {
  const u = 1 - t;
  return 3 * u * u * p1 + 6 * u * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

/**
 * cubic-bezier(0.65, 0, 0.35, 1), the camera curve.
 * 0 and 1 stay put. The middle eases.
 */
export function cameraEase(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  const x = Math.min(1, Math.max(0, amount));
  if (x === 0 || x === 1) return x;
  let s = x;
  for (let i = 0; i < 6; i += 1) {
    const slope = bezierDerivative(s, 0.65, 0.35);
    if (Math.abs(slope) < 1e-6) break;
    s = Math.min(1, Math.max(0, s - (bezierComponent(s, 0.65, 0.35) - x) / slope));
  }
  return bezierComponent(s, 0, 1);
}

export function flyProgress(elapsedMs: number, reducedMotion: boolean): number {
  const duration = flightDuration(reducedMotion);
  if (duration <= 0) return 1;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return cameraEase(Math.min(1, elapsedMs / duration));
}
