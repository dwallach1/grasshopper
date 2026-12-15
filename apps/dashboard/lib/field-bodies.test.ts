import { describe, expect, test } from 'bun:test';

import { bodiesAt, bookBreath, fieldBodies, fieldPlacement, fieldSparks } from './field-bodies';
import type { BooksSection } from './steward-books';

function section(openPrice: number | null, line: number | null): BooksSection {
  return {
    slug: 'quantanamo',
    name: 'QUANTANAMO',
    unit: 'USD',
    value: 100,
    return_pct: 1,
    risk: null,
    over: false,
    open: [{
      holding: {
        id: 'eq:AAA',
        name: 'AAA',
        glyph: 'AAA',
        book: 'QUANTANAMO',
        book_short: 'QNT',
        steward: 'QUANTANAMO',
        steward_slug: 'quantanamo',
        venue: 'equity',
        unit: 'USD',
        life: 'live',
        cost: 10,
        mark: openPrice,
        change_pct: null,
        size: 2,
        upl: openPrice === null ? null : (openPrice - 10) * 2,
        note: '',
        thesis_id: null,
        thesis_name: null,
        untagged: null,
        rules_in_force: [],
        clip_note: null,
        invalidation: line === null ? null : { price: line, note: null },
      },
      name: 'AAA',
      question: null,
      thesis: null,
      why: 'Held for the test.',
      exit: null,
      earnings: null,
      lesson_waiting: false,
      clip_chip: null,
      track: { trades: 0, wins: null, score: null, label: 'no track record yet', backtest: null },
    }],
    watching: [],
    set_aside: [],
    closed: [],
    lesson_gaps: 0,
    checks: [],
    forecast: null,
  };
}

describe('field placement', () => {
  test('a missing line is not given a distance', () => {
    expect(fieldPlacement(20, null).kind).toBe('unmarked');
  });

  test('room above the line sits inside the horizon, and a breach sits on it', () => {
    const far = fieldPlacement(100, 50);
    const near = fieldPlacement(100, 99.5);
    const through = fieldPlacement(90, 100);
    expect(far.kind).toBe('room');
    expect(near.kind).toBe('near');
    expect(through.kind).toBe('through');
    expect(far.radius).toBeLessThan(near.radius);
    expect(through.radius).toBe(1);
  });

  test('a past frame drops today\'s mark instead of replaying it', () => {
    const bodies = fieldBodies([section(20, 10)], new Map([['AAA', '2026-01-01T00:00:00.000Z']]));
    const past = bodiesAt(bodies, Date.parse('2026-06-01T00:00:00.000Z'), false);
    expect(past[0]?.mark).toBeNull();
    expect(past[0]?.kind).toBe('unmarked');
  });

  test('the book breath is the day P/L over NAV, and a missing day is not a pulse', () => {
    expect(bookBreath(-20, 4000)).toBeCloseTo(0.005);
    expect(bookBreath(null, 4000)).toBeNull();
  });

  test('one stored fill is not a path, and two fills sit on the stop scale', () => {
    const bodies = fieldBodies([section(20, 10)], new Map());
    expect(fieldSparks(bodies, [{ symbol: 'AAA', price: 18, at: '2026-12-01T00:00:00.000Z' }])).toEqual([]);
    const sparks = fieldSparks(bodies, [
      { symbol: 'AAA', price: 18, at: '2026-12-01T00:00:00.000Z' },
      { symbol: 'AAA', price: 22, at: '2026-12-02T00:00:00.000Z' },
    ]);
    expect(sparks).toHaveLength(2);
    expect(sparks.every((spark) => spark.id === 'eq:AAA')).toBe(true);
  });
});
