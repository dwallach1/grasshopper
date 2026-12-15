import { describe, expect, test } from 'bun:test';

import { dbToGain, equalPowerDb } from './gain';
import {
  DRAWDOWN_DEAD_BAND,
  DRAWDOWN_FLOOR,
  JUST_FIFTH,
  JUST_MAJOR_THIRD,
  JUST_MINOR_THIRD,
  PAD_ROOT_HZ,
  drawdownDepth,
  drawdownFromLevels,
  harmonyFromDrawdown,
  padPartials,
} from './harmony';

describe('drawdownFromLevels', () => {
  test('matches the court examples', () => {
    const quantanamoHwm = 6098.56;
    expect(drawdownFromLevels(quantanamoHwm * (1 - 0.098), quantanamoHwm)).toBeCloseTo(0.098, 6);
    const oddsborneHwm = 524.76;
    expect(drawdownFromLevels(oddsborneHwm * (1 - 0.472), oddsborneHwm)).toBeCloseTo(0.472, 6);
    const banditHwm = 2.0207;
    expect(drawdownFromLevels(banditHwm * (1 - 0.108), banditHwm)).toBeCloseTo(0.108, 6);
  });

  test('a nav above the stored mark is a new high', () => {
    expect(drawdownFromLevels(11, 10)).toBe(0);
    expect(drawdownFromLevels(10, 10)).toBe(0);
  });

  test('stays empty when a level is missing or not positive', () => {
    expect(drawdownFromLevels(null, 10)).toBeNull();
    expect(drawdownFromLevels(10, null)).toBeNull();
    expect(drawdownFromLevels(Number.NaN, 10)).toBeNull();
    expect(drawdownFromLevels(0, 10)).toBeNull();
    expect(drawdownFromLevels(-1, 10)).toBeNull();
  });
});

describe('harmonyFromDrawdown', () => {
  test('a new high and the 10% dead band are a just major triad', () => {
    for (const drawdown of [0, DRAWDOWN_DEAD_BAND]) {
      const harmony = harmonyFromDrawdown(drawdown);
      expect(harmony?.quality).toBe('major');
      expect(harmony?.depth).toBe(0);
      expect(harmony?.scale).toBe(1);
      expect(harmony?.detuneCents).toBe(0);
      expect(harmony?.thirdRatio).toBeCloseTo(JUST_MAJOR_THIRD, 10);
      expect(harmony?.fifthRatio).toBeCloseTo(JUST_FIFTH, 10);
    }
  });

  test('the 40% floor is just minor with a quarter-tone sharp fifth', () => {
    const harmony = harmonyFromDrawdown(DRAWDOWN_FLOOR);
    expect(harmony?.quality).toBe('minor');
    expect(harmony?.depth).toBe(1);
    expect(harmony?.scale).toBe(0.5);
    expect(harmony?.detuneCents).toBe(25);
    expect(harmony?.thirdRatio).toBeCloseTo(JUST_MINOR_THIRD, 10);
    const sharp = 1200 * Math.log2(harmony?.fifthRatio ?? 0) - 1200 * Math.log2(JUST_FIFTH);
    expect(sharp).toBeCloseTo(25, 6);
  });

  test('10.8% down is the linear band between the court anchors', () => {
    const drawdown = 0.108;
    const depth = (drawdown - 0.1) / 0.3;
    expect(drawdownDepth(drawdown)).toBeCloseTo(depth, 10);
    const harmony = harmonyFromDrawdown(drawdown);
    expect(harmony?.quality).toBe('passing');
    expect(harmony?.scale).toBeCloseTo(1 - 0.5 * depth, 10);
    expect(harmony?.thirdRatio).toBeGreaterThan(JUST_MINOR_THIRD);
    expect(harmony?.thirdRatio).toBeLessThan(JUST_MAJOR_THIRD);
  });

  test('47.2% down is already on the minor floor', () => {
    expect(harmonyFromDrawdown(0.472)?.quality).toBe('minor');
    expect(harmonyFromDrawdown(0.472)?.scale).toBe(0.5);
  });

  test('missing and impossible drawdowns are not a chord', () => {
    expect(harmonyFromDrawdown(null)).toBeNull();
    expect(harmonyFromDrawdown(Number.NaN)).toBeNull();
    expect(harmonyFromDrawdown(-0.01)).toBeNull();
    expect(harmonyFromDrawdown(1.01)).toBeNull();
    expect(padPartials(null)).toBeNull();
  });

  test('pad partials sit on the 110 Hz sub and sum toward −18 LUFS', () => {
    const partials = padPartials(0);
    expect(partials?.map((partial) => partial.role)).toEqual(['root', 'third', 'fifth']);
    expect(partials?.[0]?.hz).toBe(PAD_ROOT_HZ);
    expect(partials?.[1]?.hz).toBeCloseTo(PAD_ROOT_HZ * JUST_MAJOR_THIRD, 8);
    expect(partials?.[2]?.hz).toBeCloseTo(PAD_ROOT_HZ * JUST_FIFTH, 8);
    const db = equalPowerDb(-18, 3);
    expect(partials?.[0]?.db).toBeCloseTo(db ?? 0, 8);
    expect(dbToGain(partials?.[0]?.db ?? 0)).toBeGreaterThan(0);
  });
});
