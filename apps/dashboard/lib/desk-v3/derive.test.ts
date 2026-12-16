import { describe, expect, test } from 'bun:test';

import {
  deriveBook, deriveCurve, deriveDesk, deriveLamps, deriveLots, latestHoldings, num, nyDate, sanitize,
  seenFrom, sinceDiff, tierForGain, tradeStats, weekStart, deriveClosed, deriveFills,
} from './derive';
import { money, pct, signedMoney, NO_SIGNAL } from './format';
import { buildLetter } from './letter';
import type { RawDesk, RawTables } from './types';

const NOW = Date.parse('2026-12-16T21:00:00Z'); // Wed 4pm ET

function tables(over: Partial<RawTables> = {}): RawTables {
  return {
    account_snapshots: [
      { observed_at: '2026-08-24T20:00:00Z', total_value: '5000', cash: '5000' },
      { observed_at: '2026-12-15T20:55:00Z', total_value: '4600.00', cash: '1000' },
      { observed_at: '2026-12-15T21:10:00Z', total_value: '4650.00', cash: '1000' },
      { observed_at: '2026-12-16T15:00:00Z', total_value: '4640.00', cash: '1000' },
      { observed_at: '2026-12-16T20:55:00Z', total_value: '4700.00', cash: '1200' },
    ],
    portfolio_exposure: [
      { observed_at: '2026-12-16T20:55:00Z', symbol: 'AAA', quantity: '10', average_buy_price: '100', last_price: '113' },
      { observed_at: '2026-12-16T20:55:00Z', symbol: 'BBB', quantity: '20', average_buy_price: '50', last_price: '49' },
      { observed_at: '2026-12-16T20:55:00Z', symbol: 'PLTR', quantity: '5', average_buy_price: '10', last_price: '10' },
      { observed_at: '2026-12-15T20:55:00Z', symbol: 'AAA', quantity: '10', average_buy_price: '100', last_price: '90' },
    ],
    position_episodes: [
      { id: 'e1', symbol: 'AAA', status: 'open', quantity: '10', average_cost: '100', opened_at: '2026-12-09T15:00:00Z', closed_at: null, thesis_id: 'earnings_gap_structure', invalidation_price: '94', invalidation_note: 'structural', earnings_hold: true, next_report: '2026-12-09 pm' },
      { id: 'e2', symbol: 'BBB', status: 'open', quantity: '20', average_cost: '50', opened_at: '2026-12-15T15:00:00Z', closed_at: null, thesis_id: 'non_earnings_pullback', invalidation_price: '46.5', invalidation_note: null, earnings_hold: true, next_report: '2026-12-17 am', starter: { label: '1 of 6', below_confidence_gate: true } },
      { id: 'e3', symbol: 'PLTR', status: 'open', quantity: '5', average_cost: '10', opened_at: '2026-12-15T15:00:00Z', closed_at: null, thesis_id: null, invalidation_price: '9', invalidation_note: null },
      { id: 'e4', symbol: 'CCC', status: 'closed', quantity: '0', average_cost: '20', opened_at: '2026-12-01T15:00:00Z', closed_at: '2026-12-16T14:40:00Z', thesis_id: null, invalidation_price: '18', invalidation_note: null },
    ],
    trade_intents: [
      { id: 'i1', position_episode_id: 'e2', symbol: 'BBB', side: 'buy', status: 'filled', notional: '1000', quantity: '20', created_at: '2026-12-15T15:00:00Z' },
      { id: 'i2', position_episode_id: 'e4', symbol: 'CCC', side: 'sell', status: 'filled', notional: '220', quantity: '10', created_at: '2026-12-16T14:40:00Z' },
      { id: 'i3', position_episode_id: 'e3', symbol: 'PLTR', side: 'buy', status: 'filled', notional: '50', quantity: '5', created_at: '2026-12-15T15:00:00Z' },
    ],
    broker_fills: [
      { id: 'f1', trade_intent_id: 'i1', quantity: '20', price: '50', executed_at: '2026-12-15T15:00:05Z' },
      { id: 'f2', trade_intent_id: 'i2', quantity: '10', price: '22', executed_at: '2026-12-16T14:40:05Z' },
      { id: 'f3', trade_intent_id: 'i3', quantity: '5', price: '10', executed_at: '2026-12-15T15:00:05Z' },
    ],
    trade_outcomes: [
      { id: 'o1', instrument: 'CCC', thesis_id: null, opened_at: '2026-12-01T15:00:00Z', closed_at: '2026-12-16T14:40:00Z', cost: '200', proceeds: '220', realized_pnl: '20', exit_reason: 'trail' },
      { id: 'o2', instrument: 'DDD', thesis_id: null, opened_at: '2026-11-01T15:00:00Z', closed_at: '2026-11-11T15:00:00Z', cost: '400', proceeds: '370', realized_pnl: '-30', exit_reason: 'line exit' },
      { id: 'o3', instrument: 'PLTR', thesis_id: null, opened_at: '2026-11-01T15:00:00Z', closed_at: '2026-11-11T15:00:00Z', cost: '1', proceeds: '999', realized_pnl: '998', exit_reason: null },
    ],
    lot_risk_state: [
      { lot_id: 'e1', symbol: 'AAA', ratchet_stage: 'cost', line_price: '100', line_reason: 'cost', high_water_price: '115', risk_to_stop_usd: '130', is_earnings_hold: false, seat_index: null, changed_at: '2026-12-15T00:00:00Z' },
    ],
    equity_implied_moves: [
      { lot_id: 'e2', symbol: 'BBB', report_date: '2026-12-17', report_timing: 'am', reported: false, straddle_price: '5', underlying_price: '50' },
    ],
    catalysts: [
      { id: 1, symbol: 'BBB', catalyst_type: 'earnings', event_date: '2026-12-17', summary: null, status: 'upcoming' },
      { id: 2, symbol: 'ZZZ', catalyst_type: 'earnings', event_date: '2026-12-10', summary: null, status: 'printed' },
      { id: 3, symbol: 'PLTR', catalyst_type: 'earnings', event_date: '2026-12-20', summary: null, status: 'upcoming' },
    ],
    desk_rules: [
      { rule_id: 'old', title: 'Old', purpose: null, mechanism: null, status: 'repealed', verdict: null, ruling_summary: null, ruling_date: '2026-10-01' },
      { rule_id: 'ratchet', title: 'Ratchet', purpose: null, mechanism: null, status: 'in_force', verdict: null, ruling_summary: null, ruling_date: '2026-12-11' },
    ],
    research_lessons: [
      { id: 1, thesis_id: null, lesson_type: 'exit', summary: 'Red open after a beat means exit.', incorporated: true, retired_at: null, created_at: '2026-12-16T22:00:00Z' },
      { id: 2, thesis_id: null, lesson_type: 'exit', summary: 'PLTR is never actionable.', incorporated: true, retired_at: null, created_at: '2026-12-16T22:00:00Z' },
    ],
    research_queue: [],
    agent_narration: [
      { id: 'n1', ts: '2026-12-16T14:41:00Z', steward: 'quantanamo', kind: 'fill', text: 'Sold CCC at the open.', symbol: 'CCC' },
      { id: 'n2', ts: '2026-12-16T14:42:00Z', steward: 'quantanamo', kind: 'note', text: 'PLTR window note', symbol: null },
    ],
    daily_letter: [],
    benchmark_closes: [
      { symbol: 'SPY', session_date: '2026-08-24', close: '500' },
      { symbol: 'SPY', session_date: '2026-12-15', close: '550' },
    ],
    runs: [],
    desk_agents: [],
    ...over,
  };
}

const raw = (t: RawTables = tables()): RawDesk => ({ schema: 'desk.raw.v3', generated_at: '2026-12-16T21:00:00Z', account: '7638', tables: t, missing: {} });

describe('primitives', () => {
  test('num parses numerics and never invents a zero', () => {
    expect(num('4670.4566')).toBe(4670.4566);
    expect(num(null)).toBeNull();
    expect(num('')).toBeNull();
    expect(num('abc')).toBeNull();
  });
  test('nyDate maps late-UTC prints back to the NY session', () => {
    expect(nyDate('2026-12-16T00:24:00Z')).toBe('2026-12-15');
    expect(nyDate('2026-12-16 20:54:45.9+00')).toBe('2026-12-16');
  });
  test('weekStart is the Monday', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
  });
  test('ratchet tiers +8 / +12 / +20', () => {
    expect(tierForGain(0.05)).toBe('structural');
    expect(tierForGain(0.08)).toBe('cost');
    expect(tierForGain(0.13)).toBe('trail');
    expect(tierForGain(0.2)).toBe('trim');
    expect(tierForGain(null)).toBeNull();
  });
});

describe('sanitize', () => {
  test('drops PLTR everywhere, including notes that name it', () => {
    const s = sanitize(raw()).tables;
    expect(s.position_episodes.some((e) => e.symbol === 'PLTR')).toBe(false);
    expect(s.portfolio_exposure.some((e) => e.symbol === 'PLTR')).toBe(false);
    expect(s.trade_outcomes.some((e) => e.instrument === 'PLTR')).toBe(false);
    expect(s.broker_fills.map((f) => f.id)).toEqual(['f1', 'f2']);
    expect(s.catalysts.some((c) => c.symbol === 'PLTR')).toBe(false);
    expect(s.agent_narration.map((n) => n.id)).toEqual(['n1']);
    expect(s.research_lessons.map((l) => l.id)).toEqual([1]);
  });
  test('redacts PLTR and Palantir in desk_rules prose and keeps the rules', () => {
    const r = raw();
    r.tables.desk_rules = [
      { rule_id: 'deployment-philosophy-60-80', title: 'Deployment philosophy', purpose: 'Deploy with velocity.', mechanism: 'Never margin, never PLTR, equities only.', status: 'in_force', verdict: 'uphold', ruling_summary: 'Approved.', ruling_date: null },
      { rule_id: 'old', title: 'pltr rule', purpose: 'Palantir shares.', mechanism: null, status: 'repealed', verdict: 'strike', ruling_summary: 'See PALANTIR filing.', ruling_date: null },
    ];
    const rules = sanitize(r).tables.desk_rules;
    expect(rules.map((x) => x.rule_id)).toEqual(['deployment-philosophy-60-80', 'old']);
    expect(rules[0]!.mechanism).toBe('Never margin, never restricted symbol, equities only.');
    expect(rules[0]!.status).toBe('in_force');
    expect(rules[1]!.title).toBe('restricted symbol rule');
    expect(rules[1]!.purpose).toBe('restricted symbol shares.');
    expect(rules[1]!.ruling_summary).toBe('See restricted symbol filing.');
    expect(JSON.stringify(rules)).not.toMatch(/pltr|palantir/i);
  });
  test('a missing table is [] and flagged, not zero', () => {
    const r = raw();
    delete (r.tables as Partial<RawTables>).trade_outcomes;
    const s = sanitize(r);
    expect(s.tables.trade_outcomes).toEqual([]);
    expect(s.missing.trade_outcomes).toBe('not_returned');
  });
});

describe('book', () => {
  const t = sanitize(raw()).tables;
  test('NAV, cash, day P/L from the prior session close, vs-start', () => {
    const b = deriveBook(t);
    expect(b.nav).toBe(4700);
    expect(b.cash).toBe(1200);
    expect(b.prevClose).toBe(4650);
    expect(b.dayPnl).toBeCloseTo(50, 6);
    expect(b.sinceStart).toBeCloseTo(-300, 6);
    expect(b.invested).toBeCloseTo(10 * 113 + 20 * 49, 6);
    expect(b.deployedPct).toBeCloseTo((1130 + 980) / 4700, 6);
    expect(b.hwm).toBe(5000);
    expect(b.drawdownPct).toBeCloseTo(4700 / 5000 - 1, 6);
  });
  test('no snapshots means no signal, never zero', () => {
    const b = deriveBook({ ...t, account_snapshots: [] });
    expect(b.nav).toBeNull();
    expect(b.dayPnl).toBeNull();
    expect(b.sinceStart).toBeNull();
    expect(money(b.nav)).toBe(NO_SIGNAL);
  });
  test('latest holdings use only the newest observation', () => {
    expect(latestHoldings(t.portfolio_exposure).map((h) => h.symbol).sort()).toEqual(['AAA', 'BBB']);
  });
});

describe('lots + lamps', () => {
  const t = sanitize(raw()).tables;
  const lots = deriveLots(t, NOW);
  test('open lots, line distance, ratchet tiers, seats', () => {
    expect(lots.map((l) => l.symbol)).toEqual(['BBB', 'AAA']); // nearest to its line first
    const aaa = lots.find((l) => l.symbol === 'AAA')!;
    expect(aaa.line).toBe(100); // lot_risk_state beats the entry line
    expect(aaa.stage).toBe('cost');
    expect(aaa.stageStored).toBe(true);
    expect(aaa.earnedTier).toBe('trail');
    expect(aaa.nextTier?.tier).toBe('trim');
    expect(aaa.nextTier?.price).toBeCloseTo(120, 6);
    expect(aaa.seatTaken).toBe(false); // its print already passed
    const bbb = lots.find((l) => l.symbol === 'BBB')!;
    expect(bbb.toLinePct).toBeCloseTo((49 - 46.5) / 49, 6);
    expect(bbb.impliedMovePct).toBeCloseTo(0.1, 6);
    expect(bbb.lineInsideImplied).toBe(true);
    expect(bbb.seatTaken).toBe(true);
    expect(bbb.belowGate).toBe(true);
  });
  test('lamps', () => {
    const b = deriveBook(t);
    const lamps = Object.fromEntries(deriveLamps(b, lots, t, NOW).map((l) => [l.id, l]));
    expect(lamps.lots!.value).toBe('2 / 8');
    expect(lamps.seats!.value).toBe('1 / 2');
    expect(lamps.starters!.used).toBe(1); // BBB opened Tue of this week; AAA last week; PLTR dropped
    expect(lamps.deploy!.lamp).toBe('warn'); // 45% is under the 60–80 target
    expect(lamps.margin!.lamp).toBe('ok');
  });
  test('missing mark: no signal, not a zero distance', () => {
    const l = deriveLots({ ...t, portfolio_exposure: [] }, NOW);
    expect(l.every((x) => x.last === null && x.toLinePct === null && x.pnl === null)).toBe(true);
    expect(pct(l[0]!.toLinePct)).toBe(NO_SIGNAL);
  });
});

describe('trades + curves', () => {
  const t = sanitize(raw()).tables;
  test('closed-trade stats', () => {
    const s = tradeStats(deriveClosed(t));
    expect(s.n).toBe(2);
    expect(s.winRate).toBe(0.5);
    expect(s.realized).toBe(-10);
    expect(s.expectancy).toBe(-5);
    expect(s.profitFactor).toBeCloseTo(20 / 30, 6);
    expect(s.best?.symbol).toBe('CCC');
  });
  test('empty ledger stats are null', () => {
    const s = tradeStats([]);
    expect(s.winRate).toBeNull();
    expect(s.realized).toBeNull();
  });
  test('equity curve rebases SPY to start NAV and tracks underwater', () => {
    const c = deriveCurve(t);
    expect(c.map((p) => p.date)).toEqual(['2026-08-24', '2026-12-15', '2026-12-16']);
    expect(c[1]!.bench).toBeCloseTo(5500, 6);
    expect(c[2]!.benchExact).toBe(false);
    expect(c[2]!.underwater).toBeCloseTo(4700 / 5000 - 1, 6);
  });
  test('fills join intents for symbol and side', () => {
    const f = deriveFills(t);
    expect(f[0]).toMatchObject({ symbol: 'CCC', side: 'sell', qty: 10, price: 22, date: '2026-12-16' });
  });
});

describe('since you last looked', () => {
  test('diff reports opened lots, line moves and new fills', () => {
    const d = deriveDesk(raw(), NOW);
    const prev = { at: '2026-12-15T12:00:00Z', nav: 4650, lots: { AAA: { line: 94, stage: 'structural' as const }, ZZZ: { line: 10, stage: null } }, fillIds: ['f1'], lessonIds: [], narrationIds: [] };
    const curr = seenFrom(d.book, d.lots, d.fills, d.lessons, d.narration, '2026-12-16T21:00:00Z');
    const diff = sinceDiff(prev, curr, d.fills)!;
    expect(diff.opened).toEqual(['BBB']);
    expect(diff.closed).toEqual(['ZZZ']);
    expect(diff.lineMoves).toEqual([{ symbol: 'AAA', from: 94, to: 100 }]);
    expect(diff.newFills.map((f) => f.id)).toEqual(['f2']);
    expect(diff.navDelta).toBe(50);
    expect(diff.quiet).toBe(false);
  });
  test('first visit has no diff', () => {
    const d = deriveDesk(raw(), NOW);
    expect(sinceDiff(null, seenFrom(d.book, d.lots, d.fills, d.lessons, d.narration, 'x'), d.fills)).toBeNull();
  });
});

describe('letter + desk', () => {
  test('letter synthesizes the session from raw rows', () => {
    const d = deriveDesk(raw(), NOW);
    const L = buildLetter(d, '2026-12-16');
    expect(L.headline).toBe('NAV $4,700.00, +$50.00 on the day');
    expect(L.exits.map((e) => e.symbol)).toEqual(['CCC']);
    expect(L.figures.find((f) => f.label === 'SPY')!.value).toBe(NO_SIGNAL); // no 12/16 SPY close stored
    expect(L.lessons).toHaveLength(1);
    expect(L.prev).toBe('2026-12-15');
    expect(L.next).toBeNull();
  });
  test('upcoming catalysts skip past dates and PLTR, flag held lots', () => {
    const d = deriveDesk(raw(), NOW);
    expect(d.upcoming.map((u) => u.symbol + (u.held ? '*' : ''))).toEqual(['BBB*']);
    expect(d.rules[0]!.rule_id).toBe('ratchet');
  });
  test('format', () => {
    expect(signedMoney(-37.76)).toBe('−$37.76');
    expect(signedMoney(null)).toBe(NO_SIGNAL);
    expect(pct(0.0273, 1, true)).toBe('+2.7%');
  });
});
