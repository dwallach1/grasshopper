import { describe, expect, test } from 'bun:test';

import { finalFrame } from './playback';
import { parseChronoscopeDocument } from './parse';
import { buildTimeline } from './timeline';

const BUNDLE = {
  generated_at: '2026-12-17T20:00:00.000Z',
  source: 'snapshot',
  book: {
    current_nav: 1,
    starting_nav: 1,
    cash: 1,
    deployed: 1,
    names: [],
  },
  snapshots: [
    {
      observed_at: '2026-12-14T15:00:00.000Z',
      account_label: 'Personal',
      total_value: '1',
      equity_value: '1',
      cash: '0',
      buying_power: '0',
      source: 'robinhood_mcp',
    },
    {
      id: 17,
      observed_at: '2026-12-17T20:00:00.000Z',
      account_label: 'Agentic',
      total_value: '12000.00',
      equity_value: '7000.00',
      cash: '5000.00',
      buying_power: '5000.00',
      source: 'robinhood_mcp',
    },
    {
      observed_at: 'not-a-time',
      account_label: 'Agentic',
      total_value: '0',
      equity_value: '0',
      cash: '0',
      buying_power: '0',
    },
  ],
  fills: [
    {
      id: 'fill-aapl',
      trade_intent_id: 'intent-1',
      quantity: '10',
      price: '100.5',
      executed_at: '2026-12-17T15:00:00.000Z',
    },
  ],
  intents: [
    { id: 'intent-1', account_key: 'agentic-7638', symbol: 'aapl', side: 'buy' },
  ],
  positions: [
    {
      id: 'ep-aapl',
      account_key: 'agentic-7638',
      symbol: 'AAPL',
      status: 'open',
      quantity: '10',
      average_cost: '100.5',
      opened_at: '2026-12-17T15:00:00.000Z',
      closed_at: null,
      invalidation_price: '90',
    },
  ],
  lessons: [
    { id: 4, lesson_type: 'postmortem', summary: 'The line was the trade.', created_at: '2026-12-17T20:30:00.000Z' },
  ],
  benchmarks: [
    { symbol: 'SPY', session_date: '2026-12-17', close: '510.25' },
    { symbol: 'QQQ', session_date: '2026-12-17', close: '400' },
    { symbol: 'SPY', session_date: '2026-12-16', close: '0' },
  ],
  exposures: [
    {
      symbol: 'AAPL',
      quantity: '10',
      average_buy_price: '100.5',
      last_price: '120',
      observed_at: '2026-12-17T20:00:00.000Z',
      account_last4: '7638',
    },
  ],
  lot_daily_marks: [
    {
      position_episode_id: 'ep-aapl',
      symbol: 'AAPL',
      session_date: '2026-12-17',
      close: '119.5',
      prev_close: '100',
    },
  ],
  agent_narration: [
    { id: 'narr-1', steward: 'quantanamo', at: '2026-12-17T18:00:00.000Z', kind: 'decision', text: 'Bought AAPL.' },
    { id: 'narr-bandit', steward: 'bandit', at: '2026-12-17T18:05:00.000Z', kind: 'observation', text: 'Ignore me.' },
  ],
  decision_timeline: [
    {
      id: 'dec-1',
      steward: 'quantanamo',
      at: '2026-12-17T14:00:00.000Z',
      symbol: 'NVDA',
      action: 'pass',
      reason: 'too extended',
      candidate_id: 'cand-1',
    },
  ],
  decision_candidates: [
    {
      id: 'cand-1',
      steward: 'quantanamo',
      venue: 'equity',
      decided_at: '2026-12-17T14:00:00.000Z',
      decision: 'skip',
      instrument: 'NVDA',
      reason: 'duplicate of the timeline row',
    },
    {
      id: 'cand-sol',
      steward: 'bandit',
      venue: 'meme',
      decided_at: '2026-12-17T14:05:00.000Z',
      decision: 'skip',
      instrument: 'BONK',
      reason: 'not this book',
    },
  ],
  trade_outcomes: [
    {
      id: 'out-usd',
      steward: 'quantanamo',
      venue: 'equity',
      unit: 'USD',
      instrument: 'MSFT',
      closed_at: '2026-12-10T21:00:00.000Z',
      realized_pnl: '250.00',
    },
    {
      id: 'out-sol',
      steward: 'bandit',
      venue: 'meme',
      unit: 'SOL',
      instrument: 'BONK',
      closed_at: '2026-12-11T21:00:00.000Z',
      realized_pnl: '9999',
    },
  ],
};

describe('chronoscope parse', () => {
  test('reads a desk bundle and keeps today equal to the stored snapshot, not the book aggregate', () => {
    const document = parseChronoscopeDocument(JSON.stringify(BUNDLE));
    expect(document.source).toBe('desk_bundle');
    expect(document.ledger.snapshots).toHaveLength(1);
    expect(document.ledger.snapshots[0]?.nav.value).toBe(12000);
    expect(document.ledger.snapshots[0]?.row_id).toBe('17');
    expect(document.skipped_rows).toBeGreaterThan(0);

    const frame = finalFrame(buildTimeline(document.ledger));
    expect(frame?.nav?.value).toBe(12000);
    expect(frame?.cash?.value).toBe(5000);
    expect(frame?.equity?.value).toBe(7000);
    expect(frame?.buying_power?.value).toBe(5000);
    expect(frame?.nav?.ref.row_id).toBe('17');
    expect(frame?.nav?.ref.table).toBe('account_snapshots');
    expect(frame?.spy?.value).toBe(510.25);
    expect(frame?.lots.find((lot) => lot.symbol === 'AAPL')?.mark?.value).toBe(119.5);
    expect(frame?.lots.find((lot) => lot.symbol === 'AAPL')?.day_change_pct).toBeNull();

    const fill = document.ledger.fills[0];
    expect(fill?.symbol).toBe('AAPL');
    expect(fill?.side).toBe('buy');
    expect(fill?.price.value).toBe(100.5);
    expect(document.ledger.benchmarks.map((row) => row.row_id)).toEqual(['SPY:2026-12-17']);
    expect(document.ledger.passes.map((row) => row.row_id)).toEqual([]);
    expect(document.ledger.decisions.map((row) => row.row_id)).toEqual(['dec-1']);
    expect(document.ledger.outcomes.map((row) => row.row_id)).toEqual(['out-usd']);
    expect(document.ledger.narration.map((row) => row.row_id)).toEqual(['narr-1']);
  });

  test('a ledger document can supply the optional tables, and a missing nav is not zero', () => {
    const document = parseChronoscopeDocument(JSON.stringify({
      kind: 'chronoscope_ledger',
      generated_at: '2026-12-15T21:00:00.000Z',
      account_snapshots: [
        {
          id: 'snap',
          observed_at: '2026-12-15T20:00:00.000Z',
          account_label: 'Agentic',
          total_value: null,
          equity_value: '1',
          cash: '1',
          buying_power: '1',
        },
      ],
      book_daily_state: [
        {
          steward: 'quantanamo',
          session_date: '2026-12-15',
          nav: '4520.25',
          cash: '1000',
          spy_close: '500',
          open_lots: [{ id: 'ep-1', symbol: 'MCO', qty: '4', mark: '70', line: '60', stage: '1' }],
        },
      ],
    }));
    expect(document.source).toBe('chronoscope_ledger');
    expect(document.ledger.snapshots).toHaveLength(0);
    const frame = finalFrame(buildTimeline(document.ledger));
    expect(frame?.nav?.value).toBe(4520.25);
    expect(frame?.cash?.value).toBe(1000);
    expect(frame?.equity).toBeNull();
    expect(frame?.buying_power).toBeNull();
    expect(frame?.nav?.ref.table).toBe('book_daily_state');
    expect(frame?.spy?.value).toBe(500);
    expect(frame?.spy?.ref.column).toBe('spy_close');
    expect(frame?.lots[0]?.mark?.value).toBe(70);
    expect(frame?.lots[0]?.quantity?.value).toBe(4);
  });

  test('rejects a non-json body', () => {
    expect(() => parseChronoscopeDocument('not json')).toThrow('not JSON');
    expect(() => parseChronoscopeDocument('{"generated_at":"nope"}')).toThrow('generated_at');
  });
});
