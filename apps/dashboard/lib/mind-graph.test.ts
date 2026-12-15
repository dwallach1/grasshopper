import { describe, expect, test } from 'bun:test';

import { mindGraph, paperCurves } from './mind-graph';
import type { CycleRow, LessonRow, StrategyTestRow } from './ledger-types';

function cycle(id: number): CycleRow {
  return {
    id,
    external_key: null,
    thesis_id: 't1',
    hypothesis: 'Drift persists',
    preregistered_outcome: 'Positive mean',
    preregistered_at: null,
    stage: 'locked',
    status: 'open',
    iteration: null,
    market_regime: null,
  };
}

function strategyTest(id: number, cycleId: number): StrategyTestRow {
  return {
    id,
    external_key: `k${id}`,
    cycle_id: cycleId,
    variant_label: 'base',
    status: 'survived',
    total_return: null,
    max_drawdown: null,
    deflated_sharpe: null,
    cost_multiplier: 1,
    stress_regime: null,
    failure_reason: null,
    autopsy: null,
    tested_at: '2026-12-01T00:00:00.000Z',
    price_source: null,
    window_start: null,
    window_end: null,
    symbols: [],
    params_json: {},
  } as StrategyTestRow;
}

describe('mind graph', () => {
  test('a line is drawn only when both ends are in the graph', () => {
    const lesson = {
      id: 1,
      cycle_id: 9,
      test_id: 3,
      thesis_id: 't1',
      lesson_type: 'stop',
      summary: 'The line held.',
      market_regime: null,
      incorporated: false,
      created_at: '2026-12-02T00:00:00.000Z',
    } satisfies LessonRow;
    const graph = mindGraph({
      cycles: [cycle(4)],
      tests: [strategyTest(3, 4)],
      lessons: [lesson],
    });
    expect(graph.links.map((link) => `${link.from}>${link.to}`).sort()).toEqual([
      'lesson:1>test:3',
      'test:3>cycle:4',
    ]);
  });

  test('one paper price is not a curve', () => {
    expect(paperCurves([{ session_date: '2026-12-01', rule_id: 'rev', symbol: 'AAA', action: 'buy', paper_price: 10 }])).toEqual([]);
    const curves = paperCurves([
      { session_date: '2026-12-01', rule_id: 'rev', symbol: 'AAA', action: 'buy', paper_price: 10 },
      { session_date: '2026-12-02', rule_id: 'rev', symbol: 'BBB', action: 'buy', paper_price: 12 },
    ]);
    expect(curves[0]?.points[1]?.value).toBeCloseTo(20);
  });
});
