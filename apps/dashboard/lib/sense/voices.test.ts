import { describe, expect, test } from 'bun:test';

import { dbToGain } from './gain';
import { bootCues, breachCue, fillCue, lockOnCue } from './cues';
import { bellImpulse, pinkNoiseSamples } from './noise';
import { mayBoot, mayPlay } from './gate';
import { sessionForSound } from './session';
import {
  DRONE_FAR_HZ,
  DRONE_NEAR_HZ,
  LOT_HZ,
  MAX_VOICES,
  NIGHTFALL_UNISON_HZ,
  cutoffHz,
  droneGain,
  lineProximity,
  lotVoiceLimit,
  nightfallEnvelope,
  nightfallSeconds,
  selectLotVoices,
  selectNightfall,
  type LotSense,
} from './voices';

function lot(patch: Partial<LotSense> & Pick<LotSense, 'id'>): LotSense {
  return {
    angle: 0,
    mark: 100,
    line: 90,
    weight: 1,
    dayChange: 0,
    ...patch,
  };
}

describe('lot voices', () => {
  test('a missing mark, angle, or weight is left out', () => {
    const sounded = selectLotVoices(
      [
        lot({ id: 'priced', angle: Math.PI / 2, weight: 2, mark: 100, line: 98 }),
        lot({ id: 'no-mark', mark: null }),
        lot({ id: 'no-angle', angle: null }),
        lot({ id: 'no-weight', weight: null }),
        lot({ id: 'zero-weight', weight: 0 }),
      ],
      8,
    );
    expect(sounded.map((row) => row.id)).toEqual(['priced']);
    expect(sounded[0]?.pan).toBeCloseTo(1, 8);
    expect(sounded[0]?.hz).toBe(LOT_HZ);
    expect(sounded[0]?.proximity).toBeCloseTo(1 - 0.02 / 0.5, 8);
  });

  test('the nearest names take the voice slots', () => {
    const sounded = selectLotVoices(
      [
        lot({ id: 'far', mark: 100, line: 50, weight: 9 }),
        lot({ id: 'near', mark: 100, line: 99, weight: 1 }),
      ],
      1,
    );
    expect(sounded.map((row) => row.id)).toEqual(['near']);
  });

  test('weight splits the −24 dB bed and does not invent a share', () => {
    const sounded = selectLotVoices(
      [
        lot({ id: 'a', weight: 3, angle: 0 }),
        lot({ id: 'b', weight: 1, angle: -Math.PI / 2 }),
      ],
      8,
    );
    const bed = dbToGain(-24);
    expect(bed).not.toBeNull();
    const gains = sounded.map((row) => row.gain);
    expect(gains[0]).toBeCloseTo((bed ?? 0) * 0.75, 8);
    expect(gains[1]).toBeCloseTo((bed ?? 0) * 0.25, 8);
    expect(sounded[1]?.pan).toBeCloseTo(-1, 8);
  });

  test('the voice cap keeps the pad, the noise, and a fill inside 12', () => {
    expect(lotVoiceLimit(0)).toBe(MAX_VOICES - 4);
    expect(lotVoiceLimit(2) + 3 + 1 + 2).toBe(MAX_VOICES);
    expect(lineProximity(null, 10)).toBeNull();
    expect(lineProximity(100, 100)).toBe(1);
    expect(cutoffHz(0)).toBe(DRONE_FAR_HZ);
    expect(cutoffHz(1)).toBe(DRONE_NEAR_HZ);
    expect(DRONE_NEAR_HZ / DRONE_FAR_HZ).toBe(16);
    expect(droneGain(0)).toBeCloseTo(dbToGain(-40) ?? 0, 8);
    expect(droneGain(1)).toBeCloseTo(dbToGain(-24) ?? 0, 8);
  });
});

describe('nightfall', () => {
  test('pitch follows day change and a missing change is silent', () => {
    const notes = selectNightfall(
      [
        lot({ id: 'flat', dayChange: 0, weight: 1 }),
        lot({ id: 'up', dayChange: 0.01, weight: 1 }),
        lot({ id: 'missing', dayChange: null, weight: 4 }),
      ],
      12,
    );
    expect(notes.map((note) => note.id).sort()).toEqual(['flat', 'up']);
    expect(notes.find((note) => note.id === 'flat')?.hz).toBeCloseTo(NIGHTFALL_UNISON_HZ, 8);
    expect(notes.find((note) => note.id === 'up')?.hz).toBeCloseTo(NIGHTFALL_UNISON_HZ * 2 ** (1 / 12), 6);
  });

  test('the chord stays under six seconds, and reduced motion drops the swell', () => {
    const full = nightfallEnvelope(false);
    const reduced = nightfallEnvelope(true);
    expect(nightfallSeconds(full)).toBeLessThan(6);
    expect(nightfallSeconds(reduced)).toBeLessThan(nightfallSeconds(full));
    expect(reduced.attack).toBeLessThan(full.attack);
  });
});

describe('palette cues', () => {
  test('boot is the 55 Hz swell unless motion is reduced', () => {
    expect(bootCues(true)).toBeNull();
    const cues = bootCues(false);
    expect(cues?.map((cue) => cue.hz)).toEqual([55, 110]);
    expect(cues?.[0]?.seconds).toBe(2);
    expect(cues?.[0]?.swell).toBe(true);
  });

  test('lock-on, fills, and the breach minor second use the specified ratios', () => {
    const lock = lockOnCue();
    expect(lock.hz).toBe(1200);
    expect(lock.db).toBe(-24);
    expect(lock.seconds).toBeCloseTo(0.04, 8);
    const buy = fillCue('buy');
    const sell = fillCue('sell');
    expect(buy.fromHz).toBe(880);
    expect(buy.toHz).toBeCloseTo(1320, 8);
    expect(sell.toHz).toBeCloseTo(660, 8);
    expect(buy.fmRatio).toBe(3.5);
    const breach = breachCue();
    expect(breach.lowHz).toBe(55);
    expect(breach.highHz / breach.lowHz).toBeCloseTo(2 ** (1 / 12), 8);
  });
});

describe('gates', () => {
  test('nothing plays without a gesture, and boot waits out reduced motion', () => {
    const silent = { sound: true, gestured: false, running: true };
    expect(mayPlay(silent)).toBe(false);
    expect(mayPlay({ sound: false, gestured: true, running: true })).toBe(false);
    expect(mayPlay({ sound: true, gestured: true, running: true })).toBe(true);
    expect(mayBoot({ sound: true, gestured: true, running: true }, true)).toBe(false);
    expect(mayBoot({ sound: true, gestured: true, running: true }, false)).toBe(true);
    expect(sessionForSound(true)).toBe('playback');
    expect(sessionForSound(false)).toBe('ambient');
  });
});

describe('synthesized buffers', () => {
  test('pink noise is correlated and peak-normalized', () => {
    const samples = pinkNoiseSamples(8000, 0.5, 1);
    expect(samples).not.toBeNull();
    expect(samples?.length).toBe(4000);
    let peak = 0;
    let corr = 0;
    let energy = 0;
    if (samples) {
      for (let index = 0; index < samples.length; index += 1) {
        const sample = samples[index] ?? 0;
        peak = Math.max(peak, Math.abs(sample));
        if (index === 0) continue;
        const prev = samples[index - 1] ?? 0;
        corr += sample * prev;
        energy += sample * sample;
      }
    }
    expect(peak).toBeCloseTo(1, 6);
    expect(corr / energy).toBeGreaterThan(0.5);
  });

  test('the bell tail is one second and decays', () => {
    const impulse = bellImpulse(8000, 1);
    expect(impulse?.length).toBe(8000);
    expect(Math.abs(impulse?.[0] ?? 0)).toBeGreaterThan(Math.abs(impulse?.[4000] ?? 0));
  });
});
