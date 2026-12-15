import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { contrastRatio } from '../../app/design/v2/color';
import { COLOR_TOKENS, TEXT_BACKGROUNDS, TEXT_CONTRAST_MIN, TEXT_TOKEN_NAMES, tokenByName, tokensCss } from '../../app/design/v2/tokens';
import { PROOF_HOLD_MS } from '../../components/v2/figure/figure';
import fixture from '../../components/v2/shell/fixture/desk-2026-12-14.json';
import { heightRatio } from '../../components/v2/shell/filament';
import { readShellHome, shownSymbol } from '../../components/v2/shell/home-model';
import { rankIsland, type IslandDraft } from '../../components/v2/island/priority';
import {
  ISLAND_APPEAR,
  ISLAND_COLLAPSE,
  ISLAND_EXPAND,
  ISLAND_PRESS,
  KEYBOARD_MOTION_MS,
  physicsFromSwift,
  simulateSpring,
} from './springs';

const dashboardRoot = join(import.meta.dir, '../..');

describe('v2 tokens', () => {
  test('text tokens clear 4.5:1 on abyss and surface-1', () => {
    for (const name of TEXT_TOKEN_NAMES) {
      const foreground = tokenByName(name);
      expect(foreground).not.toBeNull();
      for (const backgroundName of TEXT_BACKGROUNDS) {
        const background = tokenByName(backgroundName);
        expect(background).not.toBeNull();
        if (!foreground || !background) continue;
        const ratio = contrastRatio(foreground.oklch, background.oklch);
        expect(ratio).toBeGreaterThanOrEqual(TEXT_CONTRAST_MIN);
      }
    }
  });

  test('stylesheet matches the token source', async () => {
    const css = await readFile(join(dashboardRoot, 'app/design/v2/tokens.css'), 'utf8');
    expect(css).toBe(tokensCss());
    expect(css).toContain('color(display-p3');
    expect(css).toContain('oklch(');
    expect(COLOR_TOKENS.length).toBeGreaterThan(10);
  });
});

describe('island springs', () => {
  test('response and damping match the measured Dynamic Island fit', () => {
    expect(ISLAND_APPEAR).toEqual({ response: 0.483, dampingFraction: 0.62 });
    expect(ISLAND_EXPAND).toEqual({ response: 0.517, dampingFraction: 0.824 });
    expect(ISLAND_PRESS).toEqual({ response: 0.387, dampingFraction: 0.792 });
    expect(ISLAND_COLLAPSE).toEqual({ response: 0.479, dampingFraction: 0.894 });
  });

  test('swift units convert with mass 1', () => {
    const physics = physicsFromSwift(ISLAND_APPEAR);
    expect(physics.mass).toBe(1);
    expect(physics.stiffness).toBeCloseTo((2 * Math.PI / 0.483) ** 2, 8);
    expect(physics.damping).toBeCloseTo((4 * Math.PI * 0.62) / 0.483, 8);
  });

  test('the appear spring overshoots and then settles', () => {
    const samples = simulateSpring(ISLAND_APPEAR);
    const peak = samples.reduce((max, sample) => Math.max(max, sample.position), 0);
    const last = samples[samples.length - 1];
    expect(peak).toBeGreaterThan(1);
    expect(last?.position).toBeCloseTo(1, 2);
  });

  test('keyboard actions are zero milliseconds', async () => {
    expect(KEYBOARD_MOTION_MS).toBe(0);
    const css = await readFile(join(dashboardRoot, 'components/v2/shell/shell.css'), 'utf8');
    expect(css).toContain('[data-modality=\'keyboard\']');
    expect(css).toContain('animation-duration: 0s !important');
    expect(css).toContain('transition-duration: 0s !important');
  });
});

describe('shell home from the 12/14 snapshot', () => {
  const home = readShellHome(fixture);

  test('nav, day, and drawdown are the stored book', () => {
    expect(home.nav.text).toBe('$4,717.00');
    expect(home.nav.trace.value).toBeCloseTo(4717.0035, 4);
    expect(home.day.text).toBe('−$20.39');
    expect(home.fromPeak.text).toBe('−22.65%');
    expect(home.fromPeak.trace.value).toBeCloseTo(22.653771, 4);
    expect(home.sinceStart.text).toBe('−5.66%');
    expect(home.lightAge).toBe('2h 55m');
    expect(home.sessionWord).toBe('closed');
    expect(home.island[0]?.text).toBe('MCO 0.62% above line');
    expect(home.island.some((item) => item.text.startsWith('Closed'))).toBe(true);
  });

  test('filaments run nearest to farthest and only the open book', () => {
    expect(home.filaments.map((lot) => lot.symbol)).toEqual([
      'MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN',
    ]);
    expect(home.filaments.map((lot) => lot.distancePct?.toFixed(2))).toEqual([
      '0.62', '2.25', '2.76', '3.04', '3.33', '5.64', '5.82', '8.99',
    ]);
    expect(home.filaments[0]?.temperature).toBe('ember');
    expect(home.filaments[0]?.breath).toBe(true);
    expect(home.filaments[7]?.temperature).toBe('lumen');
    expect(home.filaments.some((lot) => lot.symbol === 'CIFR')).toBe(false);
    expect(home.filaments.some((lot) => lot.symbol === 'PLTR')).toBe(false);
    expect(home.lamps).toHaveLength(7);
    expect(home.lamps.every((lamp) => lamp.state === 'held')).toBe(true);
    expect(home.heldLabel).toBe('rules held 7/7');
    expect(home.spy.missingReason).not.toBeNull();
  });

  test('height uses log1p of percent distance, clamped at 12', () => {
    expect(heightRatio(0.615277)).toBeCloseTo(Math.log1p(0.615277) / Math.log1p(12), 10);
    expect(heightRatio(12)).toBe(1);
    expect(heightRatio(40)).toBe(1);
    expect(home.filaments[0]?.height).toBeCloseTo(heightRatio(0.615277), 8);
  });
});

describe('closed lots and PLTR', () => {
  test('a closed lot and PLTR never become a live idea', () => {
    expect(shownSymbol('CIFR', 'closed', '2026-09-30')).toBe(false);
    expect(shownSymbol('PLTR', 'open', null)).toBe(false);
    expect(shownSymbol('MCO', 'open', null)).toBe(true);
    const drafts: IslandDraft[] = [
      {
        kind: 'breach',
        text: 'CIFR under its line',
        glyph: 'breach',
        assertive: true,
        symbol: 'CIFR',
        openLot: false,
      },
      {
        kind: 'near-line',
        text: 'PLTR 0.40% above line',
        glyph: 'near',
        assertive: false,
        symbol: 'PLTR',
        openLot: true,
      },
      {
        kind: 'session',
        text: 'Closed · opens Tue 6:30 AM PT',
        glyph: 'closed',
        assertive: false,
        symbol: null,
        openLot: true,
      },
    ];
    expect(rankIsland(drafts).map((item) => item.text)).toEqual(['Closed · opens Tue 6:30 AM PT']);
  });
});

describe('proof and fonts', () => {
  test('long-press proof is half a second', () => {
    expect(PROOF_HOLD_MS).toBe(500);
  });

  test('only the mono face is preloaded', async () => {
    const source = await readFile(join(dashboardRoot, 'app/design/v2/fonts.ts'), 'utf8');
    const preloaded = source.match(/preload: true/g) ?? [];
    const deferred = source.match(/preload: false/g) ?? [];
    expect(preloaded).toHaveLength(1);
    expect(deferred).toHaveLength(2);
    expect(source.indexOf('geistMono')).toBeLessThan(source.indexOf('preload: true'));
  });
});
