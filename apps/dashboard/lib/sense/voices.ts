/**
 * Lot voices and the Nightfall chord.
 * A lot with a missing mark, line, angle, weight, or day change is left out.
 * Nothing is filled in.
 */

import { lineSortKey } from '../desk-curve';
import { HISS_DB, SOFT_DB, dbToGain, weightGains } from './gain';
import { PAD_ROOT_HZ } from './harmony';

export const MAX_VOICES = 12;
export const PAD_PARTIALS = 3;
export const NOISE_VOICES = 1;
/** Carrier plus modulator. */
export const FILL_VOICES = 2;

/** Sawtooth fundamental for a lot voice. Same pitch class as the pad root. */
export const LOT_HZ = PAD_ROOT_HZ;
/** Dark drone cutoff: the Nightfall unison, one octave above the pad root. */
export const NIGHTFALL_UNISON_HZ = PAD_ROOT_HZ * 2;
export const DRONE_FAR_HZ = NIGHTFALL_UNISON_HZ;
/** Four octaves above the dark cutoff, still on the 110 Hz series. */
export const DRONE_NEAR_HZ = NIGHTFALL_UNISON_HZ * 16;
/** fieldPlacement treats 50% of room above the line as the far end of the scale. */
export const LINE_ROOM_FULL = 0.5;
/** One stored percentage point of day change (0.01) is one semitone, capped at an octave. */
export const NIGHTFALL_CHANGE_PER_SEMITONE = 0.01;
export const NIGHTFALL_SEMITONE_CAP = 12;

export type LotSense = {
  id: string;
  /** Orbit angle in radians. */
  angle: number | null;
  mark: number | null;
  line: number | null;
  /** Position value. Loudness share. */
  weight: number | null;
  /** Day change as a fraction. 0.01 is +1%. */
  dayChange: number | null;
};

export type SoundedLot = {
  id: string;
  pan: number;
  proximity: number;
  cutoffHz: number;
  gain: number;
  hz: number;
};

export type NightfallNote = {
  id: string;
  hz: number;
  gain: number;
};

export type NightfallEnvelope = {
  attack: number;
  hold: number;
  release: number;
};

/** Voices left for lots after the pad, the noise voice, and any short cue. */
export function lotVoiceLimit(cueVoices: number): number {
  if (!Number.isFinite(cueVoices) || cueVoices < 0) return 0;
  return Math.max(0, MAX_VOICES - PAD_PARTIALS - NOISE_VOICES - Math.floor(cueVoices));
}

/**
 * 1 at the line or through it, 0 once room is at least half the mark.
 * Null when the mark or the line is missing. Same distance key as the field.
 */
export function lineProximity(mark: number | null, line: number | null): number | null {
  const key = lineSortKey(mark, line);
  if (!Number.isFinite(key)) return null;
  const room = Math.min(Math.max(key, 0), LINE_ROOM_FULL);
  return 1 - room / LINE_ROOM_FULL;
}

export function cutoffHz(proximity: number): number | null {
  if (!Number.isFinite(proximity)) return null;
  const t = Math.min(1, Math.max(0, proximity));
  return DRONE_FAR_HZ + (DRONE_NEAR_HZ - DRONE_FAR_HZ) * t;
}

/**
 * Drone level from the no-signal floor (−40 dB) up to the soft bed (−24 dB)
 * as proximity goes from 0 to 1. Null when proximity is not a real number.
 */
export function droneGain(proximity: number): number | null {
  if (!Number.isFinite(proximity)) return null;
  const t = Math.min(1, Math.max(0, proximity));
  return dbToGain(HISS_DB + t * (SOFT_DB - HISS_DB));
}

export function selectLotVoices(lots: readonly LotSense[], limit: number): readonly SoundedLot[] {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  const ready: { id: string; angle: number; proximity: number; weight: number }[] = [];
  for (const lot of lots) {
    if (lot.angle === null || !Number.isFinite(lot.angle)) continue;
    if (lot.weight === null || !Number.isFinite(lot.weight) || !(lot.weight > 0)) continue;
    const proximity = lineProximity(lot.mark, lot.line);
    if (proximity === null) continue;
    ready.push({ id: lot.id, angle: lot.angle, proximity, weight: lot.weight });
  }
  ready.sort((a, b) => {
    if (a.proximity !== b.proximity) return b.proximity - a.proximity;
    if (a.weight !== b.weight) return b.weight - a.weight;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
  const chosen = ready.slice(0, limit);
  const gains = weightGains(
    chosen.map((row) => row.weight),
    SOFT_DB,
  );
  if (gains === null) return [];
  const sounded: SoundedLot[] = [];
  for (let index = 0; index < chosen.length; index += 1) {
    const row = chosen[index];
    const gain = gains[index];
    if (row === undefined || gain === undefined) continue;
    const cutoff = cutoffHz(row.proximity);
    if (cutoff === null) continue;
    sounded.push({
      id: row.id,
      pan: Math.sin(row.angle),
      proximity: row.proximity,
      cutoffHz: cutoff,
      gain,
      hz: LOT_HZ,
    });
  }
  return sounded;
}

export function loudestProximity(lots: readonly SoundedLot[]): number | null {
  let best: number | null = null;
  for (const lot of lots) {
    if (best === null || lot.proximity > best) best = lot.proximity;
  }
  return best;
}

export function nightfallSemitones(dayChange: number | null): number | null {
  if (dayChange === null || !Number.isFinite(dayChange)) return null;
  const semis = dayChange / NIGHTFALL_CHANGE_PER_SEMITONE;
  if (semis > NIGHTFALL_SEMITONE_CAP) return NIGHTFALL_SEMITONE_CAP;
  if (semis < -NIGHTFALL_SEMITONE_CAP) return -NIGHTFALL_SEMITONE_CAP;
  return semis;
}

export function selectNightfall(lots: readonly LotSense[], limit: number): readonly NightfallNote[] {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  const ready: { id: string; hz: number; weight: number }[] = [];
  for (const lot of lots) {
    const semis = nightfallSemitones(lot.dayChange);
    if (semis === null) continue;
    if (lot.weight === null || !Number.isFinite(lot.weight) || !(lot.weight > 0)) continue;
    ready.push({
      id: lot.id,
      hz: NIGHTFALL_UNISON_HZ * 2 ** (semis / 12),
      weight: lot.weight,
    });
  }
  ready.sort((a, b) => {
    if (a.weight !== b.weight) return b.weight - a.weight;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
  const chosen = ready.slice(0, limit);
  const gains = weightGains(
    chosen.map((row) => row.weight),
    SOFT_DB,
  );
  if (gains === null) return [];
  const notes: NightfallNote[] = [];
  for (let index = 0; index < chosen.length; index += 1) {
    const row = chosen[index];
    const gain = gains[index];
    if (row === undefined || gain === undefined) continue;
    notes.push({ id: row.id, hz: row.hz, gain });
  }
  return notes;
}

/** Full chord under 6 seconds. Reduced motion drops the swell and shortens the hold. */
export function nightfallEnvelope(reducedMotion: boolean): NightfallEnvelope {
  if (reducedMotion) return { attack: 0.01, hold: 1, release: 0.01 };
  return { attack: 0.4, hold: 4, release: 0.8 };
}

export function nightfallSeconds(envelope: NightfallEnvelope): number {
  return envelope.attack + envelope.hold + envelope.release;
}
