/**
 * Palette cues. Every number here is from the design bible, or a ratio of one.
 * No samples.
 */

import { HISS_DB, MASTER_LUFS, SOFT_DB, equalPowerDb } from './gain';

export type SineCue = {
  kind: 'sine';
  hz: number;
  db: number;
  seconds: number;
  swell: boolean;
};

export type BellCue = {
  kind: 'bell';
  fromHz: number;
  toHz: number;
  fmRatio: number;
  /** Peak modulation index. Decays to 0 over `seconds`. */
  fmIndex: number;
  seconds: number;
  db: number;
};

export type DyadCue = {
  kind: 'dyad';
  lowHz: number;
  highHz: number;
  seconds: number;
  db: number;
};

const BOOT_HZ = 55;
const BOOT_SUB_HZ = 110;
const BOOT_SECONDS = 2;
const LOCK_ON_HZ = 1200;
const LOCK_ON_SECONDS = 0.04;
const FILL_CARRIER_HZ = BOOT_HZ * 16;
const FILL_FM_RATIO = 3.5;
const FILL_SECONDS = 0.9;
const FILL_FM_INDEX = 2;
const BREACH_SECONDS = 0.6;
/** Gap between the two near-line ticks. Same 80 ms as the Android pattern. */
export const NEAR_LINE_GAP_SECONDS = 0.08;

/** 55 Hz plus the 110 Hz sub, two-second swell. Null under reduced motion (the swell is the cue). */
export function bootCues(reducedMotion: boolean): readonly SineCue[] | null {
  if (reducedMotion) return null;
  const db = equalPowerDb(MASTER_LUFS, 2);
  if (db === null) return null;
  return [
    { kind: 'sine', hz: BOOT_HZ, db, seconds: BOOT_SECONDS, swell: true },
    { kind: 'sine', hz: BOOT_SUB_HZ, db, seconds: BOOT_SECONDS, swell: true },
  ];
}

/** 1.2 kHz sine, 40 ms, −24 dB. Also the scrub tick. */
export function lockOnCue(): SineCue {
  return { kind: 'sine', hz: LOCK_ON_HZ, db: SOFT_DB, seconds: LOCK_ON_SECONDS, swell: false };
}

/** Buy: rising just fifth. Sell: falling just fourth. FM ratio 3.5. Carrier is 55 Hz × 16. */
export function fillCue(side: 'buy' | 'sell'): BellCue {
  const toHz = side === 'buy' ? FILL_CARRIER_HZ * (3 / 2) : FILL_CARRIER_HZ * (3 / 4);
  return {
    kind: 'bell',
    fromHz: FILL_CARRIER_HZ,
    toHz,
    fmRatio: FILL_FM_RATIO,
    fmIndex: FILL_FM_INDEX,
    seconds: FILL_SECONDS,
    db: MASTER_LUFS,
  };
}

/** Low minor second on the 55 Hz boot tone. */
export function breachCue(): DyadCue {
  return {
    kind: 'dyad',
    lowHz: BOOT_HZ,
    highHz: BOOT_HZ * 2 ** (1 / 12),
    seconds: BREACH_SECONDS,
    db: MASTER_LUFS,
  };
}

export function hissDb(): number {
  return HISS_DB;
}
