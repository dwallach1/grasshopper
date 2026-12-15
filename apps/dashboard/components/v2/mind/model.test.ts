import { describe, expect, test } from 'bun:test';

import history from './__fixtures__/mind-2026-12-14.json';
import { buildMind, filterCounts, isQuantThesis, parseMindHistory } from './model';

const parsed = parseMindHistory(JSON.stringify(history));
if (parsed === null) throw new Error('mind fixture does not parse');
const model = buildMind(parsed);

describe('Mind is stored rows', () => {
  test('test ledger counts come from strategy_tests rows', () => {
    expect(model.testCounts.killed).toBe(71);
    expect(model.testCounts.survived).toBe(4);
    expect(model.testCounts.retired).toBe(19);
    const counts = filterCounts(model.items);
    expect(counts.killed).toBe(71);
    expect(counts.survived).toBe(4);
    expect(counts.retired).toBe(19);
  });

  test('every item is provable', () => {
    for (const item of model.items) {
      expect(['strategy_tests', 'research_lessons', 'belief_updates']).toContain(item.ref.table);
      expect(item.ref.row_id.length).toBeGreaterThan(0);
    }
    for (const card of model.theses) expect(card.ref.table).toBe('theses');
  });

  test('PLTR never appears', () => {
    expect(/\bPLTR\b/.test(JSON.stringify(model.items))).toBe(false);
    expect(/\bPLTR\b/.test(JSON.stringify(model.theses))).toBe(false);
    expect((model.withheld.research_lessons ?? 0) + (model.withheld.belief_updates ?? 0)).toBeGreaterThan(0);
  });

  test('only this desk’s theses', () => {
    expect(isQuantThesis('earnings_gap_structure')).toBe(true);
    expect(isQuantThesis('meme_flush_rebound')).toBe(false);
    expect(isQuantThesis('weather_same_day_high')).toBe(false);
    expect(model.theses.some((card) => card.id.startsWith('meme_'))).toBe(false);
  });

  test('newest first, killed tests keep their stored failure reason', () => {
    const dated = model.items.filter((item) => item.at !== null).map((item) => item.at ?? '');
    for (let index = 1; index < dated.length; index += 1) expect((dated[index - 1] ?? '') >= (dated[index] ?? '')).toBe(true);
    const killed = model.items.filter((item) => item.kind === 'test' && item.status === 'killed');
    expect(killed.every((item) => item.kind === 'test' && (item.text === null || item.text.length > 0))).toBe(true);
  });
});
