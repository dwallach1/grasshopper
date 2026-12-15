/**
 * Level law for synthesized cues.
 * −18 LUFS is the program target (a 1 kHz sine at −18 dBFS).
 * Cue decibels in the palette are dBFS on the voice, before the limiter.
 */

export const MASTER_LUFS = -18;
/** Lock-on blip, and the soft-voice bed shared by lot voices. */
export const SOFT_DB = -24;
/** Pink hiss while a missing value is focused. */
export const HISS_DB = -40;

export type LimiterSettings = {
  thresholdDb: number;
  kneeDb: number;
  ratio: number;
  attackSec: number;
  releaseSec: number;
};

/**
 * Soft ceiling above the program so a −18 LUFS pad is not crushed.
 * Peaks above −12 dBFS are compressed.
 */
export function limiterSettings(): LimiterSettings {
  return {
    thresholdDb: -12,
    kneeDb: 6,
    ratio: 12,
    attackSec: 0.003,
    releaseSec: 0.25,
  };
}

export function dbToGain(db: number): number | null {
  if (!Number.isFinite(db)) return null;
  return 10 ** (db / 20);
}

/** Per-voice dB so `count` equal, uncorrelated voices sum to `programDb`. */
export function equalPowerDb(programDb: number, count: number): number | null {
  if (!Number.isFinite(programDb) || !Number.isInteger(count) || count < 1) return null;
  return programDb - 10 * Math.log10(count);
}

/**
 * Split a program level by weight. Null when any weight is missing or not positive,
 * so a gap is not treated as silence-with-a-share.
 */
export function weightGains(weights: readonly number[], programDb: number): number[] | null {
  const bed = dbToGain(programDb);
  if (bed === null) return null;
  if (weights.length === 0) return [];
  let sum = 0;
  for (const weight of weights) {
    if (!Number.isFinite(weight) || !(weight > 0)) return null;
    sum += weight;
  }
  if (!(sum > 0)) return null;
  return weights.map((weight) => bed * (weight / sum));
}
