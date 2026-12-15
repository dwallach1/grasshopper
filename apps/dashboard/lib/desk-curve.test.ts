import { describe, expect, test } from 'bun:test';

import {
  chartDomain,
  drawdownPercent,
  finiteCurve,
  heldDays,
  lessonDisposition,
  lineSortKey,
  mapBenchmarkCloses,
  nearLine,
  pnlAttribution,
  priceTrack,
  rebaseSpy,
  seriesAsOf,
  spyRead,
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

describe('SPY rebase', () => {
  test('uses the last official close on or before the book start and skips nothing in between', () => {
    const start = Date.parse('2026-12-09T15:00:00.000Z') / 1000;
    const points = rebaseSpy([
      { symbol: 'SPY', session_date: '2026-12-08', close: 100 },
      { symbol: 'SPY', session_date: '2026-12-10', close: 110 },
      { symbol: 'QQQ', session_date: '2026-12-10', close: 50 },
    ], start);
    expect(points).toHaveLength(2);
    expect(points[0]?.value).toBe(0);
    expect(points[1]?.value).toBeCloseTo(10);
  });

  test('is empty when every close is after the book start', () => {
    const start = Date.parse('2020-01-02T15:00:00.000Z') / 1000;
    expect(rebaseSpy([{ symbol: 'SPY', session_date: '2026-12-08', close: 100 }], start)).toEqual([]);
  });

  test('a series that ends years before the book is not reported as flat', () => {
    const start = Date.parse('2026-12-09T15:00:00.000Z') / 1000;
    const read = spyRead([
      { symbol: 'SPY', session_date: '2020-12-08', close: 370 },
    ], start, Date.parse('2026-12-15T00:00:00.000Z'));
    expect(read.value).toBeNull();
    expect(read.through).toBe('2020-12-08');
  });

  test('seriesAsOf keeps the last close at or before the frame', () => {
    const points = [
      { time: 100, value: 1 },
      { time: 200, value: 2 },
    ];
    expect(seriesAsOf(points, 150_000)).toBe(1);
    expect(seriesAsOf(points, 50_000)).toBeNull();
  });

  test('map drops a non-positive close', () => {
    expect(mapBenchmarkCloses([{ symbol: 'SPY', session_date: '2026-12-08', close: 0 }])).toEqual([]);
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
