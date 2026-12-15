import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildLots, waterlineOf } from '../desk-v2/lots';
import { parseDeskText } from '../desk-v2/parse';
import type { WaterlineStrand } from '../desk-v2/types';
import { CLAMP_PCT, heightFor, layout, rectsIntersect, temperatureOf } from './layout';

const fixtureText = readFileSync(join(import.meta.dir, '../desk-v2/__fixtures__/desk-2026-12-14.json'), 'utf8');

function fixtureStrands(): WaterlineStrand[] {
  const parsed = parseDeskText(fixtureText);
  if (!parsed.ok) throw new Error(parsed.reason);
  return waterlineOf(buildLots(parsed.bundle));
}

const NAMES = ['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN', 'GOOGL', 'NVDA', 'BRK.B', 'TSLA', 'META', 'CRWD', 'SNOW', 'ABNB', 'UBER', 'NFLX'];

function synthetic(count: number, seed: number): WaterlineStrand[] {
  const strands: WaterlineStrand[] = [];
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  for (let i = 0; i < count; i += 1) {
    const roll = next();
    strands.push({
      symbol: NAMES[i % NAMES.length] ?? 'X',
      lotId: 'lot-' + i,
      distancePct: roll < 0.08 ? null : roll < 0.15 ? -next() * 3 : next() * 16,
      prevDistancePct: next() < 0.2 ? null : next() * 10,
      weight: next() < 0.1 ? null : next() * 0.2,
      stage: null,
      gateDays: next() < 0.3 ? Math.floor(next() * 120) : null,
      earningsSeat: next() < 0.2,
      costPct: next() * 6 - 3,
      lockedProfit: next() < 0.3,
      provenance: { value: null, source: null, row_id: null, field: null, observed_at: null, writer: null, missing_reason: 'test' },
    });
  }
  return strands;
}

describe('waterline layout on the 12/14 fixture', () => {
  const strands = fixtureStrands();

  test('nearest lot is leftmost, in the stored order', () => {
    const out = layout(strands, { width: 393, height: 340 });
    expect(out.slots.map((slot) => slot.symbol)).toEqual(['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN']);
    expect(out.slots.map((slot) => slot.distanceText)).toEqual(['0.62', '2.25', '2.76', '3.04', '3.33', '5.64', '5.82', '8.99']);
    for (let i = 1; i < out.slots.length; i += 1) {
      expect((out.slots[i]?.x ?? 0) > (out.slots[i - 1]?.x ?? 0)).toBe(true);
    }
    expect(out.slots[0]?.temperature).toBe('ember-hot');
    expect(out.slots[0]?.breathes).toBe(true);
    expect(out.slots[7]?.temperature).toBe('lumen');
    expect(out.slots.filter((slot) => slot.breathes).map((slot) => slot.symbol)).toEqual(['MCO']);
  });

  test('order does not depend on input order', () => {
    const reversed = [...strands].reverse();
    expect(layout(reversed, { width: 1040, height: 440 }).slots.map((slot) => slot.symbol)).toEqual(
      layout(strands, { width: 1040, height: 440 }).slots.map((slot) => slot.symbol),
    );
  });

  test('summary names the nearest and farthest', () => {
    const out = layout(strands, { width: 393, height: 340 });
    expect(out.summary).toBe('8 lots. Nearest MCO, 0.62% above its line. Farthest AMGN, 8.99% above its line.');
  });

  test('PLTR never renders', () => {
    const first = strands[0];
    if (first === undefined) throw new Error('fixture has no lots');
    const out = layout([...strands, { ...first, symbol: 'PLTR', lotId: 'x', distancePct: 0.1 }], { width: 393, height: 340 });
    expect(out.slots.some((slot) => slot.symbol === 'PLTR')).toBe(false);
  });
});

describe('height formula', () => {
  test('log height is exact and clamps at 12%', () => {
    expect(heightFor(0, 300)).toBe(0);
    expect(heightFor(1, 300)).toBeCloseTo((300 * Math.log1p(1)) / Math.log1p(12), 10);
    expect(heightFor(0.62, 300)).toBeCloseTo((300 * Math.log1p(0.62)) / Math.log1p(12), 10);
    expect(heightFor(CLAMP_PCT, 300)).toBeCloseTo(300, 10);
    expect(heightFor(40, 300)).toBeCloseTo(300, 10);
  });

  test('a negative distance renders under water', () => {
    const strand = synthetic(1, 3)[0];
    if (strand === undefined) throw new Error('no strand');
    const out = layout([{ ...strand, distancePct: -0.8 }], { width: 393, height: 340 });
    expect((out.slots[0]?.tip ?? 0) < 0).toBe(true);
    expect(out.slots[0]?.temperature).toBe('signal');
    expect(out.slots[0]?.distanceText).toBe('\u22120.80');
    expect(temperatureOf(1.5)).toBe('ember');
    expect(temperatureOf(3)).toBe('neutral');
  });

  test('no signal is last and has no filament', () => {
    const strands = synthetic(6, 11).map((strand, index) => ({ ...strand, distancePct: index === 0 ? null : index }));
    const out = layout(strands, { width: 393, height: 340 });
    const last = out.slots[out.slots.length - 1];
    expect(last?.distanceText).toBe('no signal');
    expect(last?.tip).toBe(0);
    expect(last?.temperature).toBe('none');
  });
});

describe('labels never overlap', () => {
  const widths: number[] = [];
  for (let width = 320; width <= 1440; width += 8) widths.push(width);

  test('1–16 lots at widths 320–1440, every label inside the box and apart', () => {
    let checked = 0;
    for (let count = 1; count <= 16; count += 1) {
      for (const width of widths) {
        const out = layout(synthetic(count, count * 7919 + width), { width, height: 360 });
        expect(out.slots.length).toBe(count);
        for (let i = 0; i < out.slots.length; i += 1) {
          const a = out.slots[i];
          if (a === undefined) continue;
          expect(a.label.x).toBeGreaterThanOrEqual(0);
          expect(a.label.x + a.label.width).toBeLessThanOrEqual(width);
          expect(a.label.y).toBeGreaterThanOrEqual(out.sceneHeight);
          expect(a.label.y + a.label.height).toBeLessThanOrEqual(out.height);
          for (let j = i + 1; j < out.slots.length; j += 1) {
            const b = out.slots[j];
            if (b === undefined) continue;
            if (rectsIntersect(a.label, b.label)) {
              throw new Error('overlap ' + a.symbol + '/' + b.symbol + ' n=' + count + ' w=' + width);
            }
            checked += 1;
          }
        }
        // nearest lot leftmost
        const first = out.slots[0];
        const live = out.slots.filter((slot) => slot.strand.distancePct !== null);
        const nearest = Math.min(...live.map((slot) => slot.strand.distancePct ?? Infinity));
        if (live.length > 0) expect(first?.strand.distancePct).toBe(nearest);
      }
    }
    expect(checked > 10000).toBe(true);
  });

  test('a label is wide enough for its longest line', () => {
    for (let count = 1; count <= 16; count += 1) {
      const out = layout(synthetic(count, count), { width: 320, height: 360 });
      for (const slot of out.slots) {
        const chars = Math.max(slot.symbol.length, slot.distanceText.length);
        expect(slot.label.width).toBeGreaterThanOrEqual(chars * 7.3);
      }
    }
  });

  test('more than 16 strands are dropped, never squeezed', () => {
    const out = layout(synthetic(18, 5), { width: 393, height: 340 });
    expect(out.slots.length).toBe(16);
    expect(out.dropped.length).toBe(2);
  });
});

describe('empty book', () => {
  test('the horizon sits where a full book puts it, gate or no gate', () => {
    const box = { width: 393, height: 330 };
    const strand = (symbol: string, gateDays: number | null) => ({
      symbol, lotId: symbol, distancePct: 3, prevDistancePct: null, weight: 0.1, stage: 'none' as const,
      gateDays, earningsSeat: false, costPct: null, lockedProfit: false,
      provenance: { value: 3, source: null, row_id: null, field: null, observed_at: null, writer: null, missing_reason: null },
    });
    const empty = layout([], box);
    expect(layout([strand('AAA', null)], box).lineY).toBe(empty.lineY);
    expect(layout([strand('AAA', 12)], box).lineY).toBe(empty.lineY);
    expect(empty.sceneHeight).toBe(layout([strand('AAA', 12), strand('BBB', null)], box).sceneHeight);
  });
});
