import { describe, expect, test } from 'bun:test';

import { stampAngles } from './angle-stamp';
import { sampleGlyphPoints } from './glyph-sample';
import {
  breathePeriod,
  breatheSample,
  emberVisible,
  fitParticleGrid,
  horizonAlert,
  memoryBrightness,
  outcomeDirection,
  outcomeFill,
  particleCeiling,
  reducedMotionActive,
  sampleCubicBezier,
} from './signals';
import { ORRERY_BUDGET, ORRERY_MOTION } from './tokens';
import { writeNightfallLut } from '../post/nightfall-lut';

describe('orrery shader signals', () => {
  test('embers only inside the gap, and a missing gap stays dark', () => {
    expect(emberVisible(0.02, 0.02)).toBe(true);
    expect(emberVisible(0, 0.02)).toBe(true);
    expect(emberVisible(0.021, 0.02)).toBe(false);
    expect(emberVisible(-0.01, 0.02)).toBe(false);
    expect(emberVisible(null, 0.02)).toBe(false);
  });

  test('the ring reddens inside the alert gap and not beyond it', () => {
    expect(horizonAlert(0, 0.01)).toBe(1);
    expect(horizonAlert(0.005, 0.01)).toBeCloseTo(0.5);
    expect(horizonAlert(0.02, 0.01)).toBe(0);
    expect(horizonAlert(null, 0.01)).toBe(0);
    expect(horizonAlert(-0.01, 0.01)).toBe(0);
  });

  test('memory brightness follows magnitude and does not treat a zero return as missing', () => {
    expect(memoryBrightness(0, 0.25, 3, 4)).toBeCloseTo(0.25);
    expect(memoryBrightness(0.18, 0.25, 3, 4)).toBeCloseTo(0.79);
    expect(memoryBrightness(-0.18, 0.25, 3, 4)).toBeCloseTo(0.79);
    expect(memoryBrightness(2, 0.25, 3, 1.2)).toBeCloseTo(1.2);
  });

  test('a missing day change does not invent a pulse', () => {
    expect(breathePeriod(null, 4, 8)).toBeNull();
    expect(breathePeriod(0, 4, 8)).toBe(4);
    expect(breathePeriod(0.25, 4, 8)).toBeCloseTo(4 / 3);
    expect(breatheSample(1, null)).toBe(0);
    expect(breatheSample(1, 4)).toBeCloseTo(Math.sin((1 / 4) * Math.PI * 2));
  });

  test('arrive eases out and the bezier holds its endpoints', () => {
    const { x1, y1, x2, y2 } = ORRERY_MOTION.arrive;
    expect(sampleCubicBezier(0, x1, y1, x2, y2)).toBe(0);
    expect(sampleCubicBezier(1, x1, y1, x2, y2)).toBe(1);
    expect(sampleCubicBezier(0.5, x1, y1, x2, y2)).toBeGreaterThan(0.5);
  });

  test('WebGL2 particle grids stay under the 30k cap', () => {
    const cap = particleCeiling('webgl2', ORRERY_BUDGET.firstLightWebgpu);
    expect(cap).toBe(ORRERY_BUDGET.particlesWebgl2);
    const grid = fitParticleGrid(ORRERY_BUDGET.firstLightWebgpu, cap, ORRERY_BUDGET.textureEdge);
    expect(grid.count).toBeLessThanOrEqual(ORRERY_BUDGET.particlesWebgl2);
    expect(grid.width).toBeLessThanOrEqual(ORRERY_BUDGET.textureEdge);
    expect(grid.height).toBeLessThanOrEqual(ORRERY_BUDGET.textureEdge);
    expect(particleCeiling('webgpu', 200_000)).toBe(ORRERY_BUDGET.particlesWebgpu);
  });

  test('loss is a hollow downward mark and gain is solid and up', () => {
    expect(outcomeFill('loss')).toBe('hollow');
    expect(outcomeFill('gain')).toBe('solid');
    expect(outcomeDirection('loss')).toBe('down');
    expect(outcomeDirection('gain')).toBe('up');
    expect(outcomeDirection('flat')).toBe('level');
  });

  test('the OS reduce preference wins over a gallery that asked for motion', () => {
    expect(reducedMotionActive(false, true)).toBe(true);
    expect(reducedMotionActive(true, false)).toBe(true);
    expect(reducedMotionActive(false, false)).toBe(false);
  });

  test('scar stamps wrap onto the 512-bin ring and keep the deeper mark', () => {
    const bins = ORRERY_BUDGET.scarBins;
    const data = stampAngles(
      [
        { angle: 0, depth: 0.25 },
        { angle: Math.PI * 2, depth: 0.8 },
        { angle: Math.PI, depth: 1 },
      ],
      bins,
    );
    expect(data.length).toBe(bins * 4);
    expect(data[0]).toBe(Math.round(0.8 * 255));
    const mid = Math.floor(bins / 2) * 4;
    expect(data[mid]).toBe(255);
  });

  test('glyph sampling uses ink pixels and refuses a blank grid', () => {
    const luma = new Float32Array(16);
    luma[5] = 1;
    luma[6] = 1;
    const hit = sampleGlyphPoints({ width: 4, height: 4, luma }, 8, 2, 1, 3, 0.5);
    expect(hit.inkHits).toBe(2);
    expect(hit.positions.length).toBe(24);
    for (let i = 0; i < 8; i += 1) {
      const x = hit.positions[i * 3] ?? 0;
      expect(Math.abs(x)).toBeLessThanOrEqual(1);
    }
    const blank = sampleGlyphPoints({ width: 4, height: 4, luma: new Float32Array(16) }, 4, 2, 1, 1, 0.5);
    expect(blank.inkHits).toBe(0);
    expect(blank.positions.length).toBe(0);
  });

  test('the nightfall LUT dims the top of the ramp and stays inside 0..255', () => {
    const data = new Uint8Array(256 * 4);
    writeNightfallLut(data, { r: 0.45, g: 0.55, b: 0.8 }, { r: 0.95, g: 0.8, b: 0.55 }, 0.35);
    expect(data[3]).toBe(255);
    expect(data[0]).toBe(0);
    const top = data[255 * 4] ?? 0;
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(255);
  });
});
