/**
 * Distance to the stop, in the same units the shipped field uses.
 * fieldPlacement is the source of that radius. This module does not retune it.
 */
import { lineSortKey, NEAR_LINE } from '../desk-curve';
import { fieldPlacement, type FieldKind } from '../field-bodies';

import { missingSignal, storedSignal, type Signal } from './signal';

/** Within 2% of the line the planet grows an ember tail. The 1% band still uses nearLine. */
export const EMBER_BAND = 0.02;

export type StopPlacement = {
  readonly radius: number;
  readonly kind: FieldKind;
};

export type HorizonCue = 'unmarked' | 'through' | 'pulse' | 'ember' | 'room';

export type RingPlan = {
  readonly count: 0 | 1 | 2;
  readonly split: boolean;
};

export type RatchetStage = 0 | 1 | 2 | 3;

/** Same radius and kind as today's field. Unmarked lots park off the distance scale. */
export function stopPlacement(mark: number | null, line: number | null): StopPlacement {
  return fieldPlacement(mark, line);
}

/**
 * How the horizon should answer this mark.
 * Pulse is the shipped 1% near-line band. Ember is the wider 2% approach.
 * A missing mark or line is unmarked, not a guessed distance.
 */
export function horizonCue(mark: number | null, line: number | null): HorizonCue {
  const key = lineSortKey(mark, line);
  if (!Number.isFinite(key)) return 'unmarked';
  if (key <= 0) return 'through';
  if (key <= NEAR_LINE) return 'pulse';
  if (key <= EMBER_BAND) return 'ember';
  return 'room';
}

/**
 * Ring count for a stored ratchet stage.
 * 0 initial, 1 line at cost, 2 trailing, 3 half-sold split ring.
 */
export function ratchetRings(stage: RatchetStage): RingPlan {
  if (stage === 0) return { count: 0, split: false };
  if (stage === 1) return { count: 1, split: false };
  if (stage === 2) return { count: 2, split: false };
  return { count: 1, split: true };
}

/** Only the four stored stages count. Anything else is missing, including a blank. */
export function asRatchetStage(stage: number | null): RatchetStage | null {
  if (stage === 0 || stage === 1 || stage === 2 || stage === 3) return stage;
  return null;
}

export function ringSignal(stage: number | null, observedAt: string | null): Signal<RingPlan> {
  const stored = asRatchetStage(stage);
  if (stored === null) return missingSignal('lot_risk_state.ratchet_stage');
  return storedSignal(ratchetRings(stored), 'lot_risk_state.ratchet_stage', observedAt);
}

/** Same glyph scale as fieldBodies: sqrt of value against the largest marked lot. */
export function planetScale(value: number | null, peak: number): number {
  if (value === null || !(value > 0) || !(peak > 0)) return 0.38;
  return 0.45 + 0.55 * Math.sqrt(value / peak);
}

/**
 * Older lots turn slower. Days held is the only input.
 * A missing open date does not get a default spin.
 */
export function orbitOmega(heldDays: number | null): number | null {
  if (heldDays === null || !Number.isFinite(heldDays) || heldDays < 0) return null;
  const settled = Math.min(heldDays, 365) / 365;
  return 0.35 * (1 - 0.75 * settled);
}

/**
 * Days left until a resolution timestamp. Null when the timestamp is missing
 * or already past. Used for ODDSBORNE spin, not for radius.
 */
export function daysUntil(at: string | null, nowMs: number): number | null {
  if (!at || !Number.isFinite(nowMs)) return null;
  const stamp = Date.parse(at);
  if (!Number.isFinite(stamp)) return null;
  const days = Math.floor((stamp - nowMs) / 86_400_000);
  if (days < 0) return null;
  return days;
}

/** Closer to resolution day, faster. Null when the date is not stored. */
export function resolutionOmega(daysLeft: number | null): number | null {
  if (daysLeft === null) return null;
  const span = Math.min(daysLeft, 365) / 365;
  return 0.15 + 0.55 * (1 - span);
}

/** 0 is a far report, 1 sits on the planet. Null when the day count is missing. */
export function moonClose(days: number | null): number | null {
  if (days === null || !Number.isFinite(days)) return null;
  const span = 21;
  const clamped = Math.min(Math.max(days, 0), span);
  return 1 - clamped / span;
}

/**
 * Brightness of a closed trade in the memory sky, from realized P/L over cost.
 * Either gap leaves the star unmeasured.
 */
export function memoryBrightness(pnl: number | null, cost: number | null, size: number | null): Signal<number> {
  if (pnl === null || cost === null || size === null) return missingSignal('closed-lot-pnl');
  if (!Number.isFinite(pnl) || !(cost > 0) || !(size > 0)) return missingSignal('closed-lot-pnl');
  const basis = cost * size;
  return storedSignal(Math.min(Math.abs(pnl) / basis, 1), 'closed-lot-pnl', null);
}

/** Saturation from unrealized P/L over position value. Missing P/L stays missing. */
export function pnlSaturation(pnl: number | null, value: number | null): Signal<number> {
  if (pnl === null || value === null || !(value > 0) || !Number.isFinite(pnl)) {
    return missingSignal('unrealized-pnl');
  }
  return storedSignal(Math.min(Math.abs(pnl) / value, 1), 'unrealized-pnl', null);
}

export type BodySpring = {
  readonly position: number;
  readonly velocity: number;
};

/** Damped follow used when a mark updates a planet's radius. */
export function stepBodySpring(
  position: number,
  velocity: number,
  target: number,
  dt: number,
): BodySpring {
  const step = Math.min(Math.max(dt, 0), 0.05);
  const stiffness = 120;
  const damping = 20;
  const nextVelocity = velocity + (-stiffness * (position - target) - damping * velocity) * step;
  return { position: position + nextVelocity * step, velocity: nextVelocity };
}
