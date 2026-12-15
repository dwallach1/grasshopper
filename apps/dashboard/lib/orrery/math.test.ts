import { describe, expect, test } from 'bun:test';

import { fieldPlacement } from '../field-bodies';
import { HOME_DRAW_IDS, IPHONE_BUDGET, MIND_DRAW_IDS, dprCap, drawCallCeiling, particleCap, renderTier, textureBytes } from './budget';
import { isDoubleTap, pinchScale, readGesture } from './gestures';
import { asRatchetStage, horizonCue, ratchetRings, ringSignal, stepBodySpring, stopPlacement } from './placement';
import { cameraEase, distanceAfterPinch, distanceAfterWheel, distanceForLevel, flightDuration, flyProgress, LADDER_LEVELS, levelForDistance, stepLevel } from './zoom';

describe('stop placement', () => {
  test('radius matches fieldPlacement for room, near, breach, and a missing line', () => {
    const cases: readonly (readonly [number | null, number | null])[] = [
      [100, 50],
      [100, 99.5],
      [90, 100],
      [20, null],
      [null, 10],
    ];
    for (const [mark, line] of cases) {
      expect(stopPlacement(mark, line)).toEqual(fieldPlacement(mark, line));
    }
  });

  test('an unmarked lot is not given a distance', () => {
    expect(stopPlacement(20, null).kind).toBe('unmarked');
    expect(horizonCue(20, null)).toBe('unmarked');
  });

  test('the 1% band pulses and the 2% band grows an ember tail', () => {
    expect(horizonCue(100, 99.2)).toBe('pulse');
    expect(horizonCue(100, 98)).toBe('ember');
    expect(horizonCue(100, 50)).toBe('room');
    expect(horizonCue(90, 100)).toBe('through');
  });
});

describe('ratchet rings', () => {
  test('each stored stage has the right ring', () => {
    expect(ratchetRings(0)).toEqual({ count: 0, split: false });
    expect(ratchetRings(1)).toEqual({ count: 1, split: false });
    expect(ratchetRings(2)).toEqual({ count: 2, split: false });
    expect(ratchetRings(3)).toEqual({ count: 1, split: true });
  });

  test('a missing stage is not drawn as the initial zero rings', () => {
    expect(asRatchetStage(null)).toBeNull();
    expect(ringSignal(null, null).state).toBe('missing');
    expect(ringSignal(2, '2026-12-01T00:00:00.000Z').value).toEqual({ count: 2, split: false });
  });
});

describe('body spring', () => {
  test('a displaced radius settles on the mark', () => {
    let position = 0;
    let velocity = 0;
    for (let i = 0; i < 240; i += 1) {
      const step = stepBodySpring(position, velocity, 1, 1 / 60);
      position = step.position;
      velocity = step.velocity;
    }
    expect(position).toBeCloseTo(1, 2);
  });
});

describe('ladder', () => {
  test('the pinch walks six named levels and stops at the ends', () => {
    expect(LADDER_LEVELS).toEqual(['galaxy', 'system', 'planet', 'day', 'fill', 'row']);
    const closer = distanceAfterPinch(16, 2);
    expect(closer).toBeLessThan(16);
    expect(distanceAfterPinch(0.34, 4)).toBeCloseTo(0.34, 5);
    expect(distanceAfterWheel(7.2, -400)).toBeLessThan(7.2);
    expect(levelForDistance(16)).toBe('galaxy');
    expect(levelForDistance(0.34)).toBe('row');
    expect(stepLevel('row', 1)).toBe('row');
    expect(stepLevel('galaxy', -1)).toBe('galaxy');
    expect(stepLevel('planet', 1)).toBe('day');
    expect(distanceForLevel('planet')).toBeGreaterThan(distanceForLevel('day'));
  });

  test('reduced motion cuts the flight and the ease holds its ends', () => {
    expect(flightDuration(true)).toBe(0);
    expect(flightDuration(false)).toBeGreaterThanOrEqual(900);
    expect(flightDuration(false)).toBeLessThanOrEqual(1400);
    expect(flyProgress(0, true)).toBe(1);
    expect(cameraEase(0)).toBe(0);
    expect(cameraEase(1)).toBe(1);
    expect(cameraEase(0.7)).toBeGreaterThan(cameraEase(0.3));
  });
});

describe('gestures', () => {
  test('pinch, double tap, swipe back, and compare', () => {
    expect(pinchScale(100, 50)).toBeCloseTo(0.5);
    expect(pinchScale(0, 10)).toBeNull();
    expect(isDoubleTap(200, 4)).toBe(true);
    expect(isDoubleTap(900, 4)).toBe(false);
    expect(readGesture(1, 2, 80, 0, 0).kind).toBe('back');
    expect(readGesture(2, 4, 0, 140, 100).kind).toBe('pinch');
    expect(readGesture(2, 80, 4, 100, 100).kind).toBe('compare');
  });
});

describe('iphone budget', () => {
  test('home draws stay inside the caps and WebGPU is not the default', () => {
    expect(HOME_DRAW_IDS.length).toBeLessThanOrEqual(IPHONE_BUDGET.homeDrawCalls);
    expect(HOME_DRAW_IDS.length).toBeLessThanOrEqual(IPHONE_BUDGET.maxDrawCalls);
    expect(MIND_DRAW_IDS.length).toBeLessThanOrEqual(IPHONE_BUDGET.mindDrawCalls);
    expect(drawCallCeiling('sky')).toBe(IPHONE_BUDGET.homeDrawCalls);
    expect(renderTier('webgl2', true, false, false)).toBe('high');
    expect(renderTier('webgpu', true, false, false)).toBe('ultra');
    expect(renderTier('flat', true, false, false)).toBe('flat');
    expect(renderTier('webgl2', false, false, false)).toBe('flat');
    expect(renderTier('webgl2', true, true, false)).toBe('low');
    expect(dprCap('high', 3)).toBeLessThanOrEqual(IPHONE_BUDGET.maxDpr);
    expect(dprCap('ultra', 3)).toBe(2);
    expect(particleCap('low', 'nebula')).toBe(0);
    expect(particleCap('high', 'nebula')).toBeLessThanOrEqual(IPHONE_BUDGET.maxParticlesWebGL2);
    expect(particleCap('ultra', 'ember')).toBeLessThanOrEqual(IPHONE_BUDGET.maxEmberParticles);
    expect(textureBytes()).toBeLessThan(IPHONE_BUDGET.maxTextureBytes);
  });
});
