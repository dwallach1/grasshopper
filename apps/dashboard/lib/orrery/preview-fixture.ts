/**
 * FIXTURE — not ledger data.
 * These names exist so the placement tests and the dev preview have something to draw.
 * The desk route must not import this file.
 */
import type { DeskPayload } from '../ledger-types';
import { emptyMemeCoins } from '../meme-book';
import { emptyPredictionMarkets } from '../prediction-book';
import type { StrategyTestRow, CycleRow } from '../ledger-types';

import { emptyOrreryExtras, type OrreryExtras } from './types';

export const FIXTURE_LABEL = 'FIXTURE — not ledger data';
export const FIXTURE_NOW = Date.parse('2026-12-14T21:00:00.000Z');
export const FIXTURE_AT = '2026-12-14T21:00:00.000Z';

export function fixtureExtras(): OrreryExtras {
  return {
    ...emptyOrreryExtras(),
    lotDailyMarks: [{
      lotId: 'eq:FIXQ',
      symbol: 'FIXQ',
      sessionDate: '2026-12-14',
      close: 40,
      prevClose: 38,
      dayChangePct: 5.26,
      low: 36,
      source: 'fixture',
      fetchedAt: FIXTURE_AT,
    }],
    lotIntradayMarks: [
      { lotId: 'eq:FIXQ', symbol: 'FIXQ', at: '2026-12-14T15:00:00.000Z', price: 39, source: 'fixture' },
      { lotId: 'eq:FIXQ', symbol: 'FIXQ', at: '2026-12-14T18:00:00.000Z', price: 40, source: 'fixture' },
    ],
    lotRiskState: [{
      lotId: 'eq:FIXQ',
      symbol: 'FIXQ',
      stage: 2,
      linePrice: 30,
      lineReason: 'trail',
      changedAt: FIXTURE_AT,
    }],
    decisionCandidates: [{
      id: 'fixture-pass-1',
      steward: 'quantanamo',
      venue: 'equity',
      decidedAt: FIXTURE_AT,
      decision: 'skip',
      instrument: 'FIXP',
      reason: 'Fixture pass. The name ran.',
      passReason: 'Fixture pass reason',
      bookPrice: 10,
      counterfactualPnl: 4,
      linePrice: 8,
    }],
    decisionMarks: [
      { decisionId: 'fixture-pass-1', markKind: 'horizon', horizonSessions: 1, price: 11, observedAt: FIXTURE_AT },
      { decisionId: 'fixture-pass-1', markKind: 'horizon', horizonSessions: 5, price: 14, observedAt: FIXTURE_AT },
      { decisionId: 'fixture-pass-1', markKind: 'horizon', horizonSessions: 20, price: 18, observedAt: FIXTURE_AT },
    ],
    agentNarration: [{
      id: 'fixture-note-1',
      steward: 'quantanamo',
      at: FIXTURE_AT,
      kind: 'observation',
      text: 'Fixture sentence about FIXQ. Not a stored narration row.',
      symbols: ['FIXQ'],
      severity: null,
      runId: null,
    }],
  };
}

/** A labeled desk bundle with one lot in each system. Not a ledger snapshot. */
export function fixtureDesk(): DeskPayload {
  const predictions = emptyPredictionMarkets();
  predictions.markets = [{
    id: 'm-fixo',
    venue: 'polymarket',
    slug: 'FIXO',
    question: 'Fixture question, not a market.',
    status: 'open',
    close_time: '2026-12-28T00:00:00.000Z',
    last_yes: 0.42,
    last_no: 0.58,
    last_marked_at: FIXTURE_AT,
    thesis_id: null,
    rules_summary: null,
  }];
  predictions.pnl = [
    { id: 'pnl-o1', account_key: 'fixture', as_of: '2026-11-01T00:00:00.000Z', realized: 0, unrealized: 0, fees: 0, cash: 40, equity: 80, notes: FIXTURE_LABEL },
    { id: 'pnl-o2', account_key: 'fixture', as_of: FIXTURE_AT, realized: 2, unrealized: 2.4, fees: 0, cash: 30, equity: 90, notes: FIXTURE_LABEL },
  ];
  predictions.positions = [{
    id: 'pos-fixo',
    market_id: 'm-fixo',
    account_key: 'fixture',
    thesis_id: null,
    outcome: 'yes',
    status: 'open',
    quantity: 20,
    average_cost: 0.3,
    mark: 0.42,
    mark_at: FIXTURE_AT,
    opened_at: '2026-11-01T00:00:00.000Z',
    thesis_text: null,
    invalidation_price: 0.2,
    invalidation_note: null,
  }];
  const meme = emptyMemeCoins();
  meme.tokens = [{
    id: 'tok-fixb',
    venue: 'solana',
    mint: 'fixture-mint',
    symbol: 'FIXB',
    name: 'Fixture coin',
    status: 'active',
    bonding_curve_status: null,
    graduated_at: null,
    last_price_sol: 0.004,
    last_mcap_sol: null,
    last_marked_at: FIXTURE_AT,
    thesis_id: null,
    kill_criteria: null,
  }];
  meme.positions = [{
    id: 'pos-fixb',
    token_id: 'tok-fixb',
    account_key: 'fixture',
    thesis_id: null,
    thesis_text: null,
    status: 'open',
    quantity: 1000,
    average_cost_sol: 0.002,
    mark_sol: 0.004,
    mark_at: FIXTURE_AT,
    opened_at: '2026-10-01T00:00:00.000Z',
    invalidation_price: 0.001,
    invalidation_note: null,
  }, {
    id: 'pos-fixb-closed',
    token_id: 'tok-fixb',
    account_key: 'fixture',
    thesis_id: null,
    thesis_text: null,
    status: 'closed',
    quantity: 500,
    average_cost_sol: 0.003,
    mark_sol: 0.001,
    mark_at: FIXTURE_AT,
    opened_at: '2026-08-01T00:00:00.000Z',
    closed_at: '2026-09-01T00:00:00.000Z',
    invalidation_price: null,
    invalidation_note: null,
  }];
  meme.pnl = [
    { id: 'pnl-b1', account_key: 'fixture', as_of: '2026-08-01T00:00:00.000Z', realized: 0, unrealized: null, fees: 0, cash_sol: 2, equity_sol: 4, notes: FIXTURE_LABEL },
    { id: 'pnl-b2', account_key: 'fixture', as_of: FIXTURE_AT, realized: -0.4, unrealized: 1, fees: 0, cash_sol: 1.2, equity_sol: 5.2, notes: FIXTURE_LABEL },
  ];
  const fixture = {
    generated_at: FIXTURE_AT,
    source: 'snapshot' as const,
    book: {
      account_label: 'fixture',
      observed_at: FIXTURE_AT,
      last4: null,
      buying_power: null,
      starting_nav: 1000,
      current_nav: 1400,
      cash: 400,
      deployed: 1000,
      vs_start: 400,
      vs_start_note: FIXTURE_LABEL,
      day_pnl: 12,
      day_pnl_note: FIXTURE_LABEL,
      vs_cost: null,
      vs_cost_note: FIXTURE_LABEL,
      names: [
        { symbol: 'FIXQ', quantity: 10, average_cost: 20, cost: 200, mark: 40, pnl: 200, note: FIXTURE_LABEL },
        { symbol: 'FIXN', quantity: 4, average_cost: 10, cost: 40, mark: 10.05, pnl: 0.2, note: FIXTURE_LABEL },
        { symbol: 'FIXU', quantity: 2, average_cost: 8, cost: 16, mark: 9, pnl: 2, note: FIXTURE_LABEL },
      ],
    },
    positions: [
      position('pos-fixq', 'FIXQ', 'open', 10, 20, 30, '2026-06-01T00:00:00.000Z', null),
      position('pos-fixn', 'FIXN', 'open', 4, 10, 9.9, '2026-12-01T00:00:00.000Z', null),
      position('pos-fixu', 'FIXU', 'open', 2, 8, null, '2026-12-10T00:00:00.000Z', null),
      position('pos-fixc', 'FIXC', 'closed', 3, 15, null, '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z'),
    ],
    fill_log: [],
    prediction_markets: predictions,
    meme_coins: meme,
    earnings: [{
      lot_id: 'pos-fixq',
      symbol: 'FIXQ',
      report_date: '2026-12-18',
      report_timing: 'am' as const,
      reported: false,
      straddle_price: null,
      underlying_price: null,
      expiry_date: null,
      expiry_gap_days: null,
      expiry_loose: false,
      realized_open_gap: null,
      realized_close_to_close: null,
      realized_implied_ratio: null,
      line_jumped: null,
      score_missing_reason: null,
    }],
    theses: [],
    beliefs: [],
    lessons: [],
    cycles: [cycle()],
    tests: [testRow()],
    paper_signals: [],
    snapshots: [],
    evidence: [],
    scores: [],
    relations: [],
    runs: [],
    cloud_runs: [],
    cloud_tasks: [],
    automations: [],
    catalysts: [],
    queue: [],
    postmortems: [],
    backtest_artifacts: [],
    scenarios: [],
    agent_runs: [],
    account: null,
    exposures: [],
    intents: [],
    proposals: [],
    fills: [],
    insights: [],
    predictions: [],
    risk_controls: [],
    routines: [],
    ontology_themes: [],
    ontology_symbols: [],
    ontology_candidates: [],
    ontology_actions: [],
    counts: {
      sources: 0,
      symbols: 0,
      open_research: 0,
      tests_killed: 0,
      tests_survived: 0,
      scenario_cells: 0,
      open_positions: 0,
      queued_tasks: 0,
    },
  };
  return fixture;
}

function position(
  id: string,
  symbol: string,
  status: string,
  quantity: number,
  averageCost: number,
  line: number | null,
  openedAt: string,
  closedAt: string | null,
) {
  return {
    id,
    account_key: 'fixture',
    symbol,
    status,
    quantity,
    average_cost: averageCost,
    opened_at: openedAt,
    closed_at: closedAt,
    next_review_at: null,
    thesis_id: null,
    invalidation_price: line,
    invalidation_note: line === null ? null : FIXTURE_LABEL,
  };
}

function cycle(): CycleRow {
  return {
    id: 1,
    external_key: 'fixture-cycle',
    thesis_id: 'fixture-thesis',
    hypothesis: 'Fixture hypothesis. Not a stored cycle.',
    preregistered_outcome: 'Fixture outcome',
    preregistered_at: FIXTURE_AT,
    stage: 'test',
    status: 'open',
    iteration: 1,
    market_regime: null,
  };
}

function testRow(): StrategyTestRow {
  return {
    id: 7,
    external_key: 'fixture-test',
    cycle_id: 1,
    variant_label: 'Fixture survivor',
    status: 'survived',
    total_return: null,
    max_drawdown: null,
    deflated_sharpe: 0.4,
    cost_multiplier: 1,
    stress_regime: null,
    failure_reason: null,
    autopsy: null,
    tested_at: FIXTURE_AT,
    price_source: 'fixture',
    window_start: null,
    window_end: null,
    symbols: ['FIXQ'],
    params_json: null,
  };
}
