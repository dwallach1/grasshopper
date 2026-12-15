/**
 * Heartbeat harmony follows drawdown from the high-water mark.
 * The curve is the in-force drawdown-scaling rule
 * (`private.steward_drawdown`, docs/rules/drawdown-scaling.md):
 * scale stays 1 at or under 10% down, and falls linearly to 0.5 at 40% or more.
 * A new high is a just major triad. At the 0.5 floor the triad is just minor
 * and the fifth is a quarter-tone sharp.
 */

import { MASTER_LUFS, equalPowerDb } from './gain';

/** Dead band and floor from `private.steward_drawdown`. Fractions, not percent points. */
export const DRAWDOWN_DEAD_BAND = 0.1;
export const DRAWDOWN_FLOOR = 0.4;
/** Quarter-tone. The fifth is this sharp when the stake scale has reached 0.5. */
export const MAX_DETUNE_CENTS = 25;

/** Just major third, just minor third, just fifth. */
export const JUST_MAJOR_THIRD = 5 / 4;
export const JUST_MINOR_THIRD = 6 / 5;
export const JUST_FIFTH = 3 / 2;

/**
 * Pad root. The boot tone is 55 Hz with a 110 Hz sub; the pad sits on that sub
 * so the chord is the same pitch class and still audible on a phone speaker.
 */
export const PAD_ROOT_HZ = 110;

export type HarmonyQuality = 'major' | 'passing' | 'minor';

export type Harmony = {
  quality: HarmonyQuality;
  /** 0 inside the dead band, 1 at or past the 40% floor. */
  depth: number;
  /** Stake scale from the court rule: 1 down to 0.5. */
  scale: number;
  thirdRatio: number;
  fifthRatio: number;
  detuneCents: number;
};

export type PadPartial = {
  role: 'root' | 'third' | 'fifth';
  hz: number;
  db: number;
};

/**
 * Fraction below the high-water mark, matching `private.steward_drawdown`:
 * `greatest(0, 1 - nav / max(nav, hwm))`. A nav above the stored mark is a new
 * high (drawdown 0). Null when either level is missing or not a positive finite number.
 */
export function drawdownFromLevels(nav: number | null, hwm: number | null): number | null {
  if (nav === null || hwm === null) return null;
  if (!Number.isFinite(nav) || !Number.isFinite(hwm) || !(nav > 0) || !(hwm > 0)) return null;
  const peak = Math.max(nav, hwm);
  return Math.max(0, 1 - nav / peak);
}

/** Null when `drawdown` is not a fraction in [0, 1]. */
export function drawdownDepth(drawdown: number): number | null {
  if (!Number.isFinite(drawdown) || drawdown < 0 || drawdown > 1) return null;
  if (drawdown <= DRAWDOWN_DEAD_BAND) return 0;
  if (drawdown >= DRAWDOWN_FLOOR) return 1;
  return (drawdown - DRAWDOWN_DEAD_BAND) / (DRAWDOWN_FLOOR - DRAWDOWN_DEAD_BAND);
}

function ratioFromCents(cents: number): number {
  return 2 ** (cents / 1200);
}

export function harmonyFromDrawdown(drawdown: number | null): Harmony | null {
  if (drawdown === null) return null;
  const depth = drawdownDepth(drawdown);
  if (depth === null) return null;
  const majorCents = 1200 * Math.log2(JUST_MAJOR_THIRD);
  const minorCents = 1200 * Math.log2(JUST_MINOR_THIRD);
  const thirdCents = majorCents + (minorCents - majorCents) * depth;
  const detuneCents = depth * MAX_DETUNE_CENTS;
  const fifthCents = 1200 * Math.log2(JUST_FIFTH) + detuneCents;
  const quality: HarmonyQuality = depth === 0 ? 'major' : depth === 1 ? 'minor' : 'passing';
  return {
    quality,
    depth,
    scale: 1 - 0.5 * depth,
    thirdRatio: ratioFromCents(thirdCents),
    fifthRatio: ratioFromCents(fifthCents),
    detuneCents,
  };
}

/** Three partials at equal power summing near −18 LUFS. Null when drawdown is missing or invalid. */
export function padPartials(drawdown: number | null): readonly PadPartial[] | null {
  const harmony = harmonyFromDrawdown(drawdown);
  if (harmony === null) return null;
  const db = equalPowerDb(MASTER_LUFS, 3);
  if (db === null) return null;
  return [
    { role: 'root', hz: PAD_ROOT_HZ, db },
    { role: 'third', hz: PAD_ROOT_HZ * harmony.thirdRatio, db },
    { role: 'fifth', hz: PAD_ROOT_HZ * harmony.fifthRatio, db },
  ];
}
