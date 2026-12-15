import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { DeskPayload } from './ledger-types';
import { PALETTE } from '../app/design/tokens';
import { placeLabelBoxes } from '../app/orrery/scene/labels';
import {
  dialModel,
  islandFacts,
  islandLine,
  openLots,
  letterMissing,
  passTally,
  searchStored,
  storedHits,
  type IslandFacts,
  type PassTally,
} from '../app/orrery/ui/model';
import type { OrreryBundle, Provenance } from '@quantanamo/contracts/orrery';

const OPEN = Date.parse('2026-12-15T15:00:00Z');
const CLOSED = Date.parse('2026-12-15T22:00:00Z');

function prove<T>(value: T | null, source: string, missing: string | null = null): Provenance<T> {
  return {
    value,
    source,
    as_of: value === null ? null : '2026-12-15',
    missing_reason: missing,
  };
}

function bundle(partial: Partial<OrreryBundle> = {}): OrreryBundle {
  return {
    lot_marks: prove([], 'lot_daily_marks'),
    risk_state: prove([], 'lot_risk_state'),
    risk_log: prove([], 'lot_risk_state_log'),
    book_daily: prove([], 'book_daily_state'),
    narration: prove([], 'agent_narration'),
    timeline: prove([], 'v_decision_timeline'),
    letters: prove([], 'daily_letter'),
    paper_rules: prove([], 'paper_rule_daily'),
    session_marks: prove([], 'decision_session_marks'),
    ...partial,
  };
}

function desk(orrery: OrreryBundle | undefined): DeskPayload {
  // SAFETY: island tests only read book, intents, earnings, and orrery. The other DeskPayload arrays stay empty.
  return {
    generated_at: '2026-12-15T15:00:00Z',
    source: 'postgres',
    orrery,
    theses: [],
    beliefs: [],
    evidence: [],
    scores: [],
    relations: [],
    runs: [],
    cloud_runs: [],
    cloud_tasks: [],
    automations: [],
    catalysts: [],
    queue: [],
    lessons: [],
    postmortems: [],
    cycles: [],
    tests: [],
    backtest_artifacts: [],
    scenarios: [],
    agent_runs: [],
    account: null,
    snapshots: [],
    book: {
      account_label: null,
      observed_at: null,
      last4: null,
      buying_power: null,
      starting_nav: null,
      current_nav: null,
      cash: null,
      deployed: null,
      vs_start: null,
      vs_start_note: '',
      day_pnl: null,
      day_pnl_note: '',
      vs_cost: null,
      vs_cost_note: '',
      names: [],
    },
    positions: [],
    exposures: [],
    intents: [],
    proposals: [],
    fills: [],
    fill_log: [],
    insights: [],
    predictions: [],
    risk_controls: [],
    routines: [],
    ontology_themes: [],
    ontology_symbols: [],
    ontology_candidates: [],
    ontology_actions: [],
    counts: {
      theses: 0,
      evidence: 0,
      runs: 0,
      tests_total: 0,
      scenario_cells: 0,
      open_positions: 0,
      queued_tasks: 0,
    },
    earnings: [],
  } as DeskPayload;
}

describe('island priority', () => {
  test('a name through the line outranks a pending order', () => {
    const facts: IslandFacts = {
      orders: [{ id: 'i1', symbol: 'VEEV', side: 'buy', quantity: 12, status: 'submitted' }],
      lots: [{ lotId: 'lot-mco', symbol: 'MCO', distancePct: 4.2, sessionDate: '2026-12-15' }],
      breaches: [{ lotId: 'lot-mco', symbol: 'MCO', asOf: '2026-12-15T15:00:00Z' }],
      earnings: [],
      bookNav: null,
      bookPnl: null,
      bookAsOf: null,
      bookSource: null,
      bookRow: null,
      marksMissing: null,
    };
    const line = islandLine(facts, OPEN);
    expect(line.id).toBe('breach:lot-mco');
    expect(line.text).toBe('MCO through the line');
    expect(line.source).toBe('v_invalidation_breaches');
    expect(line.href).toBe('/lot/lot-mco');
  });

  test('a pending order is the line when nothing is through the stop', () => {
    const facts: IslandFacts = {
      orders: [{ id: 'i1', symbol: 'VEEV', side: 'buy', quantity: 12, status: 'submitted' }],
      lots: [{ lotId: 'lot-mco', symbol: 'MCO', distancePct: 4.2, sessionDate: '2026-12-15' }],
      breaches: [],
      earnings: [],
      bookNav: 1000,
      bookPnl: 1,
      bookAsOf: '2026-12-15',
      bookSource: 'book_daily_state',
      bookRow: 'quantanamo:2026-12-15',
      marksMissing: null,
    };
    expect(islandLine(facts, OPEN).text).toBe('Order pending: buy 12 VEEV');
  });

  test('a lot inside 2% is named, and a closed session says when it next opens', () => {
    const near: IslandFacts = {
      orders: [],
      lots: [{ lotId: 'lot-mco', symbol: 'MCO', distancePct: 0.4, sessionDate: '2026-12-15' }],
      breaches: [],
      earnings: [],
      bookNav: null,
      bookPnl: null,
      bookAsOf: null,
      bookSource: null,
      bookRow: null,
      marksMissing: null,
    };
    expect(islandLine(near, OPEN).text).toBe('MCO +0.40% from line');
    const quiet: IslandFacts = { ...near, lots: [] };
    const closed = islandLine(quiet, CLOSED);
    expect(closed.text.startsWith('Market closed · next open ')).toBe(true);
    expect(closed.text.endsWith(' PT')).toBe(true);
    expect(closed.source).toBe('us_equity_market_calendar');
  });

  test('missing book and marks stay NO SIGNAL instead of zero', () => {
    const line = islandLine(islandFacts(desk(undefined)), OPEN);
    expect(line.text).toBe('NO SIGNAL');
    expect(line.tone).toBe('missing');
  });
});

describe('deployment dial', () => {
  test('eight sockets and two seats come from stored risk, and a missing table is not empty', () => {
    const filled = desk(bundle({
      book_daily: prove([{
        steward: 'quantanamo',
        session_date: '2026-12-15',
        nav: 1000,
        cash: 250,
        deployed_pct: 75,
        open_risk: 40,
        hwm: 1100,
        drawdown_pct: 9,
        open_lots: [],
        realized_pnl_day: 3,
        spy_close: 500,
        unit: 'USD',
        as_of: '2026-12-15T21:00:00Z',
      }], 'book_daily_state'),
      risk_state: prove([
        { lot_id: 'a', symbol: 'MCO', ratchet_stage: 'cost', line_price: 10, line_reason: 'cost', high_water_price: 12, risk_to_stop_usd: 4, is_earnings_hold: false, seat_index: null, changed_at: '2026-12-15' },
        { lot_id: 'b', symbol: 'ORCL', ratchet_stage: 'none', line_price: 20, line_reason: 'structural', high_water_price: null, risk_to_stop_usd: 8, is_earnings_hold: true, seat_index: 2, changed_at: '2026-12-15' },
      ], 'lot_risk_state'),
    }));
    filled.positions = [
      episode('a', 'MCO', 'open', null),
      episode('b', 'ORCL', 'open', null),
      episode('cifr', 'CIFR', 'closed', '2026-09-30T20:00:00Z'),
      episode('veev', 'VEEV', 'closed', '2026-08-01T20:00:00Z'),
    ];
    const dial = dialModel(filled);
    expect(dial.deployed).toBe(75);
    expect(dial.riskRatioPct).toBe(4);
    expect(dial.sockets[0]?.symbol).toBe('MCO');
    expect(dial.sockets.filter((socket) => socket === null)).toHaveLength(7);
    expect(dial.seats[1]?.symbol).toBe('ORCL');
    expect(dial.seats[0]).toBeNull();
    const missing = dialModel(desk(bundle({
      risk_state: prove(null, 'lot_risk_state', 'not_stored'),
    })));
    expect(missing.missingRisk).toBe('not_stored');
    expect(missing.sockets.every((socket) => socket === null)).toBe(true);
    expect(dial.sockets.some((socket) => socket?.symbol === 'CIFR' || socket?.symbol === 'VEEV')).toBe(false);
    expect(dial.seats.some((seat) => seat?.symbol === 'CIFR')).toBe(false);
  });
});

describe('closed lots stay off the capsule', () => {
  test('a closed lot with a through-line mark never becomes the island', () => {
    const orrery = bundle({
      lot_marks: prove([
        mark('f06c1728-1111-4111-8111-111111111111', 'CIFR', '2026-09-30', -11.22),
        mark('mco-open', 'MCO', '2026-12-15', 1.2),
      ], 'lot_daily_marks'),
      risk_state: prove([
        { lot_id: 'f06c1728-1111-4111-8111-111111111111', symbol: 'CIFR', ratchet_stage: 'none', line_price: 8, line_reason: 'structural', high_water_price: null, risk_to_stop_usd: 1, is_earnings_hold: false, seat_index: null, changed_at: '2026-09-30' },
        { lot_id: 'veev', symbol: 'VEEV', ratchet_stage: 'none', line_price: 8, line_reason: 'structural', high_water_price: null, risk_to_stop_usd: 1, is_earnings_hold: false, seat_index: null, changed_at: '2026-08-01' },
        { lot_id: 'mco-open', symbol: 'MCO', ratchet_stage: 'cost', line_price: 40, line_reason: 'cost', high_water_price: 50, risk_to_stop_usd: 4, is_earnings_hold: false, seat_index: null, changed_at: '2026-12-15' },
      ], 'lot_risk_state'),
    });
    const live = desk(orrery);
    live.positions = [
      episode('f06c1728-1111-4111-8111-111111111111', 'CIFR', 'closed', '2026-09-30T20:00:00Z'),
      episode('veev', 'VEEV', 'closed', '2026-08-01T20:00:00Z'),
      episode('mco-open', 'MCO', 'open', null),
    ];
    const line = islandLine(islandFacts(live), OPEN);
    expect(line.text).toContain('MCO');
    expect(line.text).not.toContain('CIFR');
    expect(line.text).not.toContain('VEEV');
    expect(openLots(live.positions).map((lot) => lot.symbol)).toEqual(['MCO']);
    const chips = dialModel(live);
    const symbols = [...chips.sockets, ...chips.seats, ...chips.overflow].flatMap((row) => row ? [row.symbol] : []);
    expect(symbols).toEqual(['MCO']);
  });
});

describe('passes', () => {
  test('a lower later mark is a save and a higher one is a miss', () => {
    const orrery = bundle({
      timeline: prove([
        pass('save-1', 'AAA', 10, 8),
        pass('miss-1', 'BBB', 10, 12),
        pass('open-1', 'CCC', 10, null),
      ], 'v_decision_timeline'),
    });
    const tally: PassTally = passTally(orrery, OPEN);
    expect(tally.saves).toBe(1);
    expect(tally.misses).toBe(1);
    expect(tally.unclassified).toBe(1);
    expect(tally.netMovePct).toBe(0);
    expect(letterMissing(bundle({ letters: prove(null, 'daily_letter', 'not_stored') }))).toBe('not_stored');
  });
});

describe('stored search', () => {
  test('matches narration text and does not invent a row', () => {
    const orrery = bundle({
      narration: prove([{
        id: 'n1',
        ts: '2026-12-15T15:00:00Z',
        steward: 'quantanamo',
        kind: 'decision',
        text: 'Sold AVAV into the stop.',
        symbol: 'AVAV',
        related_ids: [],
        refs: {},
      }], 'agent_narration'),
    });
    const hits = storedHits(desk(orrery));
    expect(searchStored(hits, 'avav').map((hit) => hit.id)).toContain('narration:n1');
    expect(searchStored(hits, 'why did the model feel').length).toBe(0);
    expect(searchStored(hits, 'a').length).toBe(0);
  });
});

describe('label placement', () => {
  test('two names on the same point are separated', () => {
    const placed = placeLabelBoxes([
      { id: 'a', anchorX: 100, anchorY: 100, width: 48, height: 14, priority: 2 },
      { id: 'b', anchorX: 100, anchorY: 100, width: 48, height: 14, priority: 1 },
    ]);
    const a = placed.find((row) => row.id === 'a');
    const b = placed.find((row) => row.id === 'b');
    expect(a?.visible).toBe(true);
    expect(b?.visible).toBe(true);
    if (!a || !b) return;
    const overlap = a.x < b.x + 48 && b.x < a.x + 48 && a.y < b.y + 14 && b.y < a.y + 14;
    expect(overlap).toBe(false);
  });
});

describe('orrery ui numerals', () => {
  test('palette hex values are the ones painted in the shell', () => {
    const css = readFileSync(join(import.meta.dir, '../app/orrery/ui/orrery.css'), 'utf8');
    for (const hex of Object.values(PALETTE)) {
      expect(css.toLowerCase()).toContain(hex.toLowerCase());
    }
  });

  test('jsx under orrery/ui does not print a raw numeral', () => {
    const dir = join(import.meta.dir, '../app/orrery/ui');
    const files = readdirSync(dir).filter((name) => name.endsWith('.tsx'));
    const offenders: string[] = [];
    for (const name of files) {
      const source = readFileSync(join(dir, name), 'utf8');
      const text = source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*import .*$/gm, '')
        .replace(/<[^>]*?\s(?:[a-zA-Z0-9:-]+)="[^"]*"/g, (attribute) => attribute.replace(/"[^"]*"/g, '""'));
      const chunks = text.split('\n');
      for (const line of chunks) {
        if (!line.includes('<')) continue;
        const visible = line.replace(/\{[^}]*\}/g, '');
        if (/>[^<{]*\d[^<{]*</.test(visible) || /\{-?\d+(?:\.\d+)?\}/.test(line)) {
          offenders.push(`${name}: ${line.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

function episode(id: string, symbol: string, status: string, closedAt: string | null) {
  return {
    id,
    account_key: 'agentic-7638',
    symbol,
    status,
    quantity: 1,
    average_cost: 10,
    opened_at: '2026-01-02T15:00:00Z',
    closed_at: closedAt,
    next_review_at: null,
    thesis_id: null,
  };
}

function mark(lotId: string, symbol: string, session: string, distance: number) {
  return {
    lot_id: lotId,
    symbol,
    session_date: session,
    open: 10,
    high: 11,
    low: 9,
    close: 10,
    prev_close: 10,
    day_change_pct: 0,
    distance_to_stop_pct: distance,
    unrealized_pnl: 1,
    risk_to_stop: 1,
    quantity: 1,
    ratchet_stage: 'none' as const,
    line_price: 8,
  };
}

function pass(
  id: string,
  symbol: string,
  horizon: number,
  later: number | null,
) {
  return {
    kind: 'pass' as const,
    action: 'pass',
    at: '2026-12-15T15:00:00Z',
    steward: 'quantanamo',
    symbol,
    detail: '',
    ref_table: 'decision_candidates',
    ref_id: id,
    lot_id: null,
    pass_reason: 'stored reason',
    horizon_price: horizon,
    horizon_at: '2026-12-15T15:00:00Z',
    mark_1: null,
    mark_5: null,
    mark_20: later,
  };
}
