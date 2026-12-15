import { describe, expect, test } from 'bun:test';

import {
  chartDomain,
  drawdownPercent,
  finiteCurve,
  heldDays,
  lessonDisposition,
  lineSortKey,
  nearLine,
  pnlAttribution,
  priceTrack,
} from './desk-curve';

describe('drawdown from a real level series', () => {
  test('is zero at each new high and negative after a giveback', () => {
    const band = drawdownPercent([
      { time: 1, value: 100 },
      { time: 2, value: 110 },
      { time: 3, value: 99 },
    ]);
    expect(band.map((point) => point.value)).toEqual([0, 0, (99 - 110) / 110 * 100]);
  });

  test('drops a non-positive level instead of inventing a peak', () => {
    expect(drawdownPercent([{ time: 1, value: 0 }, { time: 2, value: Number.NaN }])).toEqual([]);
  });
});

describe('line distance', () => {
  test('a mark within 1% of the line is near, and 2% is not', () => {
    expect(nearLine(100, 99.2)).toBe(true);
    expect(nearLine(100, 98)).toBe(false);
    expect(nearLine(90, 100)).toBe(true);
    expect(nearLine(null, 10)).toBe(false);
  });

  test('sorts a breach ahead of a far line, and a missing line last', () => {
    const through = lineSortKey(90, 100);
    const far = lineSortKey(100, 80);
    const missing = lineSortKey(100, null);
    expect(through).toBeLessThan(0);
    expect(far).toBeGreaterThan(through);
    expect(missing).toBeGreaterThan(far);
  });
});

describe('held days and tracks', () => {
  test('counts whole days and stays empty without an open time', () => {
    const now = Date.parse('2026-09-18T20:00:00.000Z');
    expect(heldDays('2026-09-16T20:00:00.000Z', now)).toBe(2);
    expect(heldDays(null, now)).toBeNull();
    expect(heldDays('not-a-date', now)).toBeNull();
  });

  test('a lone price is one mark, not a second invented print', () => {
    const track = priceTrack([{ kind: 'mark', price: 48 }]);
    expect(track?.marks).toHaveLength(1);
    expect(track?.marks[0]?.price).toBe(48);
    expect(track?.marks[0]?.at).toBeCloseTo(0.5);
  });
});

describe('attribution and lesson state', () => {
  test('unmarked lots stay out of the P/L bars', () => {
    expect(pnlAttribution([
      { name: 'A', pnl: 10 },
      { name: 'B', pnl: null },
      { name: 'C', pnl: -4 },
    ]).map((row) => row.name)).toEqual(['A', 'C']);
  });

  test('disposition follows the ledger flags in order', () => {
    expect(lessonDisposition({ retired_at: '2026-01-01', incorporated: true })).toBe('retired');
    expect(lessonDisposition({ seed_kept_at: '2026-01-01' })).toBe('kept');
    expect(lessonDisposition({ incorporated: true })).toBe('playbook');
    expect(lessonDisposition({})).toBe('open');
  });
});

describe('chart domain', () => {
  test('a flat series still has a span so the line can be drawn', () => {
    const domain = chartDomain([3, 3]);
    expect(domain && domain.max).toBeGreaterThan(domain.min);
  });

  test('finiteCurve drops junk and keeps time order', () => {
    expect(finiteCurve([
      { time: 2, value: 1 },
      { time: Number.NaN, value: 1 },
      { time: 1, value: 4 },
    ])).toEqual([{ time: 1, value: 4 }, { time: 2, value: 1 }]);
  });
});
