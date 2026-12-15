import { describe, expect, test } from 'bun:test';

import {
  ORRERY_READ_LIMITS,
  mapLotMark,
  orreryBundle,
  prove,
  storedNumber,
} from './orrery';

describe('orrery provenance', () => {
  test('a missing value is null with a reason, never zero', () => {
    expect(prove(null, 'lot_daily_marks', null)).toEqual({
      value: null,
      source: 'lot_daily_marks',
      as_of: null,
      missing_reason: 'not_stored',
    });
    expect(prove(undefined, 'book_daily_state', '2026-12-15').value).toBeNull();
    expect(storedNumber(null)).toBeNull();
    expect(storedNumber(undefined)).toBeNull();
    expect(storedNumber('')).toBeNull();
    expect(storedNumber(0)).toBe(0);
  });

  test('a non-positive close is dropped and a missing day change stays null', () => {
    expect(mapLotMark({ lot_id: 'x', symbol: 'AAA', session_date: '2026-12-08', close: 0, ratchet_stage: 'none' })).toBeNull();
    expect(mapLotMark({
      lot_id: 'lot-1',
      symbol: 'AAA',
      session_date: '2026-12-08',
      close: '101.5',
      ratchet_stage: 'cost',
      day_change_pct: null,
      line_price: null,
    })).toMatchObject({
      close: 101.5,
      day_change_pct: null,
      line_price: null,
      ratchet_stage: 'cost',
    });
  });

  test('read limits stay under the 1000-row cap', () => {
    for (const limit of Object.values(ORRERY_READ_LIMITS)) {
      expect(limit).toBeLessThan(1000);
      expect(limit).toBeGreaterThan(0);
    }
  });

  test('a missing table stays null inside the bundle', () => {
    const bundle = orreryBundle({
      lotMarks: null,
      riskState: [],
      riskLog: [],
      bookDaily: [],
      narration: [],
      timeline: [],
      letters: [],
      paperRules: [],
      sessionMarks: [],
    }, { lotMarks: 'not_stored' });
    expect(bundle.lot_marks.value).toBeNull();
    expect(bundle.lot_marks.missing_reason).toBe('not_stored');
    expect(bundle.risk_state.value).toEqual([]);
    expect(bundle.risk_state.missing_reason).toBeNull();
  });
});
