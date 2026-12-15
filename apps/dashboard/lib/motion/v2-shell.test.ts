import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { contrastRatio } from '../../app/design/v2/color';
import { COLOR_TOKENS, TEXT_BACKGROUNDS, TEXT_CONTRAST_MIN, TEXT_TOKEN_NAMES, tokenByName, tokensCss } from '../../app/design/v2/tokens';
import { PROOF_HOLD_MS } from '../../components/v2/figure/figure';
import { homeView, sessionLabel } from '../../components/v2/shell/view';
import fixture from '../desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildHome, parseDeskText } from '../desk-v2';
import { v2HomeTarget } from '../ui-flag';
import { heightFor } from '../waterline/layout';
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

function snapshotHome() {
  const parsed = parseDeskText(JSON.stringify(fixture));
  if (!parsed.ok) throw new Error(parsed.reason);
  const bundle = parsed.bundle;
  const home = buildHome(bundle, { now: bundle.generatedAt ?? '', lastSeenAt: null });
  const first = bundle.bookDaily.filter((row) => row.steward === 'quantanamo').map((row) => row.sessionDate).sort()[0] ?? null;
  return { home, first, view: homeView(home, { steward: 'QUANTANAMO', firstSession: first }) };
}

describe('shell home from the 12/14 snapshot (lib/desk-v2)', () => {
  const { home, first, view } = snapshotHome();

  test('nav, day, and drawdown use the spec copy and a real minus', () => {
    expect(view.nav.text).toBe('$4,717.00');
    expect(view.nav.trace.value).toBeCloseTo(4717.0035, 4);
    expect(view.day.text).toBe('\u2212$20.39');
    expect(view.fromPeak.text).toBe('\u221222.65%');
    expect(view.sinceStart.text).toBe('\u22125.66%');
    expect(view.status).toBe('closed');
    expect(view.lightAge).toBe('2h 54m');
    expect(home.island[0]?.sentence).toBe('MCO 0.62% above line');
  });

  test('the first stored session is Mon Aug 24 at $5,000, and the peak is Tue Sep 8', () => {
    expect(first).toBe('2026-08-24');
    expect(view.firstSessionLabel).toBe('Mon Aug 24');
    expect(view.startHref).toBe('/tide?at=2026-08-24&ui=v2');
    expect(view.peakLabel).toBe('Tue Sep 8');
    expect(sessionLabel('2026-12-14')).toBe('Mon Dec 14');
  });

  test('seven lamps: six held and the earnings seat hatched, never lit', () => {
    expect(home.constitution).toHaveLength(7);
    expect(view.lamps).toEqual({ held: 6, total: 7, silent: 1, broken: 0, label: 'rules held 6/7' });
    expect(home.constitution.find((lamp) => lamp.id === 'earnings_seats')?.state).toBe('no_signal');
  });

  test('the waterline is the open book only, nearest first, with log heights', () => {
    expect(home.waterline.map((lot) => lot.symbol)).toEqual(['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN']);
    expect(home.waterline.some((lot) => lot.symbol === 'CIFR' || lot.symbol === 'PLTR')).toBe(false);
    expect(home.island.some((item) => item.symbol === 'CIFR' || item.sentence.includes('CIFR'))).toBe(false);
    expect(heightFor(0.615277, 100)).toBeCloseTo((100 * Math.log1p(0.615277)) / Math.log1p(12), 8);
    expect(view.nearestX).toBeCloseTo(6.25, 6);
  });
});

describe('the v2 switch', () => {
  test('only /?ui=v2 leaves the v1 path', () => {
    expect(v2HomeTarget(new URL('https://d.example/?ui=v2'))?.pathname).toBe('/v2');
    expect(v2HomeTarget(new URL('https://d.example/'))).toBeNull();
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
