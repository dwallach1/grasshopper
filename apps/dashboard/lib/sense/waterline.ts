/**
 * WATERLINE cues from UX_BIBLE_V2 §9.
 * Five events, nothing else. Playback stays silent until `mayPlay`
 * (sound on, a gesture, a running context). A blank id is not an event.
 * v1 palette functions in `cues.ts` stay as they are; the tick and the
 * open sweep are the v2 durations and pitches.
 */

import { breachCue, fillCue, lockOnCue, type BellCue, type DyadCue, type SineCue } from './cues';
import { mayPlay, type Audible } from './gate';
import { MASTER_LUFS, SOFT_DB, equalPowerDb } from './gain';
import { PAD_ROOT_HZ, harmonyFromDrawdown, type PadPartial } from './harmony';
import { BREACH_BUZZ_MS, TAP_MS, type HapticPlan, type HapticPlatform } from './haptics';

/** Open sweep. Soft, under the program level. */
export const OPEN_FROM_HZ = 220;
export const OPEN_TO_HZ = 2000;
export const OPEN_SECONDS = 0.6;

/** Fill tick. Same pitch law as `fillCue`, eighty milliseconds. */
export const FILL_TICK_SECONDS = 0.08;

/** Rising fifth when a line ratchets up. Two notes, 180 ms together. */
export const LINE_SECONDS = 0.18;
export const LINE_ROOT_HZ = 220;

/** Tide bed sits under the ticks. Quieter than the −18 LUFS pad. */
export const TIDE_DRONE_DB = SOFT_DB;

/** A lot inside this fraction of its line is the near cue. */
export const NEAR_LINE_FRACTION = 0.01;

export type SweepCue = {
  kind: 'sweep';
  fromHz: number;
  toHz: number;
  lowpassHz: number;
  seconds: number;
  db: number;
};

export type FifthCue = {
  kind: 'fifth';
  lowHz: number;
  highHz: number;
  noteSeconds: number;
  db: number;
};

export type WaterlineCueId = 'open' | 'fill' | 'line' | 'near' | 'breach';

export type OnceClaim = {
  heard: readonly string[];
  fresh: boolean;
};

/** 220 Hz → 2 kHz through a low-pass, 600 ms. Null when motion is reduced. */
export function openCue(reducedMotion: boolean): SweepCue | null {
  if (reducedMotion) return null;
  return {
    kind: 'sweep',
    fromHz: OPEN_FROM_HZ,
    toHz: OPEN_TO_HZ,
    lowpassHz: OPEN_TO_HZ,
    seconds: OPEN_SECONDS,
    db: SOFT_DB,
  };
}

/** Buy rises a just fifth. Sell falls a just fourth. Eighty milliseconds. */
export function fillTick(side: 'buy' | 'sell'): BellCue {
  const full = fillCue(side);
  return {
    kind: 'bell',
    fromHz: full.fromHz,
    toHz: full.toHz,
    fmRatio: full.fmRatio,
    fmIndex: full.fmIndex,
    seconds: FILL_TICK_SECONDS,
    db: full.db,
  };
}

/** Two-note rising just fifth. Each note is half of 180 ms. */
export function lineCue(): FifthCue {
  return {
    kind: 'fifth',
    lowHz: LINE_ROOT_HZ,
    highHz: LINE_ROOT_HZ * (3 / 2),
    noteSeconds: LINE_SECONDS / 2,
    db: SOFT_DB,
  };
}

/** The near cue is the existing lock-on pulse, played once per lot. */
export function nearCue(): SineCue {
  return lockOnCue();
}

/** Breach dyad. The ledger refuses a repeat. */
export function waterlineBreach(): DyadCue {
  return breachCue();
}

/**
 * First time `id` is seen, `fresh` is true and `id` joins `heard`.
 * A blank id is not an event. A repeat is not fresh.
 */
export function claimOnce(heard: readonly string[], id: string): OnceClaim | null {
  const trimmed = id.trim();
  if (trimmed === '') return null;
  if (heard.includes(trimmed)) return { heard, fresh: false };
  return { heard: [...heard, trimmed], fresh: true };
}

/**
 * `book_daily.drawdown_pct` is percent points (22.65), not a 0–1 fraction.
 * Null when the percent is missing or outside 0–100.
 */
export function drawdownFractionFromPct(drawdownPct: number | null): number | null {
  if (drawdownPct === null) return null;
  if (!Number.isFinite(drawdownPct) || drawdownPct < 0 || drawdownPct > 100) return null;
  return drawdownPct / 100;
}

/** Three just partials aimed at −24 dB. Null when drawdown is missing or not a fraction. */
export function tideDrone(drawdownFraction: number | null): readonly PadPartial[] | null {
  const harmony = harmonyFromDrawdown(drawdownFraction);
  if (harmony === null) return null;
  const db = equalPowerDb(TIDE_DRONE_DB, 3);
  if (db === null || db > MASTER_LUFS) return null;
  return [
    { role: 'root', hz: PAD_ROOT_HZ, db },
    { role: 'third', hz: PAD_ROOT_HZ * harmony.thirdRatio, db },
    { role: 'fifth', hz: PAD_ROOT_HZ * harmony.fifthRatio, db },
  ];
}

/**
 * Haptics only on a direct tap, and only for fill (light) and breach (heavy).
 * iOS has no vibrate; the tick is the sound plan. Open, line, and near are silent.
 */
export function waterlineHaptic(
  id: WaterlineCueId,
  platform: HapticPlatform,
  directTap: boolean,
): HapticPlan {
  if (!directTap || id === 'open' || id === 'line' || id === 'near') {
    return { vibrateMs: [], sound: 'none' };
  }
  if (id === 'fill') {
    if (platform === 'android') return { vibrateMs: [TAP_MS], sound: 'none' };
    return { vibrateMs: [], sound: 'tick' };
  }
  if (platform === 'android') return { vibrateMs: [BREACH_BUZZ_MS], sound: 'breach' };
  return { vibrateMs: [], sound: 'breach' };
}

/** Sound stays off until the operator has opted in and unlocked the context. */
export function waterlineAudible(audible: Audible): boolean {
  return mayPlay(audible);
}

/** Every authored level in the v2 table sits at or under the program ceiling. */
export function cueWithinMaster(db: number): boolean {
  return Number.isFinite(db) && db <= MASTER_LUFS;
}
