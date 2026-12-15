import { describe, expect, test } from 'bun:test';
import { gzipSync } from 'node:zlib';

import { GOLDEN_NARRATION, GOLDEN_TODAY, goldenDocument } from './golden';
import { buildReplayPack, replayPackJson, sessionSampleJsonBytes } from './pack';
import { sessionOf, tradingDaysBetween } from './sessions';
import { buildTimeline } from './timeline';
import {
  REPLAY_GZIP_BUDGET_BYTES,
  REPLAY_JSON_PER_100_SESSIONS_BYTES,
  REPLAY_TEXT_CAP,
} from './types';
import { emptyLedger } from './types';
import type { ChronoscopeDocument, SnapshotPrint, SpyPrint } from './types';

describe('chronoscope replay pack', () => {
  test('the final today block equals the stored totals, and a gap day stays empty', () => {
    const pack = buildReplayPack(goldenDocument());
    expect(pack.today).not.toBeNull();
    expect(pack.today?.nav).toBe(GOLDEN_TODAY.nav);
    expect(pack.today?.cash).toBe(GOLDEN_TODAY.cash);
    expect(pack.today?.equity).toBe(GOLDEN_TODAY.equity);
    expect(pack.today?.buying_power).toBe(GOLDEN_TODAY.buying_power);
    expect(pack.today?.table).toBe('account_snapshots');
    expect(pack.today?.row_id).toBe(GOLDEN_TODAY.row_id);
    expect(pack.today?.column).toBe('total_value');
    expect(pack.today?.spy).toBe(GOLDEN_TODAY.spy);

    const tuesday = pack.sessions.find((session) => session.session_date === '2026-12-15');
    expect(tuesday?.gap).toBe(true);
    expect(tuesday?.nav).toBeNull();
    expect(tuesday?.cash).toBeNull();
    expect(tuesday?.spy).toBeNull();
    expect(tuesday?.spy_gap).toBe(true);
    expect(tuesday?.lots.find((lot) => lot.symbol === 'AAPL')?.mark).toBeNull();
    expect(tuesday?.lots.find((lot) => lot.symbol === 'AAPL')?.mark_gap).toBe(true);

    const thursday = pack.sessions.find((session) => session.session_date === '2026-12-17');
    expect(thursday?.nav).toBe(GOLDEN_TODAY.nav);
    expect(thursday?.nav_held).toBe(false);
    expect(thursday?.nav_row_id).toBe(GOLDEN_TODAY.row_id);
    expect(thursday?.spy).toBe(510);

    const narration = pack.sessions
      .flatMap((session) => session.events)
      .find((event) => event.row_id === 'narr-1');
    expect(narration?.clipped).toBe(true);
    expect(narration?.text?.length).toBe(REPLAY_TEXT_CAP);
    expect(buildTimeline(goldenDocument().ledger).events.find((event) => event.ref?.row_id === 'narr-1')?.text).toBe(GOLDEN_NARRATION);
  });

  test('is deterministic and stays inside the phone budget on a long book', () => {
    const first = replayPackJson(buildReplayPack(goldenDocument()));
    const second = replayPackJson(buildReplayPack(goldenDocument()));
    expect(first).toBe(second);

    const long = longBook(400);
    const pack = buildReplayPack(long.document);
    const gzipBytes = gzipSync(Buffer.from(replayPackJson(pack))).byteLength;
    expect(gzipBytes).toBeLessThanOrEqual(REPLAY_GZIP_BUDGET_BYTES);
    expect(sessionSampleJsonBytes(pack, 100)).toBeLessThanOrEqual(REPLAY_JSON_PER_100_SESSIONS_BYTES);
    expect(pack.sessions).toHaveLength(400);
  });

  test('equals the ledger on 10 randomly sampled sessions', () => {
    const long = longBook(40);
    const dates = sampleDates(long.sessions, 10, 20261215);
    expect(dates).toHaveLength(10);
    expect(new Set(dates).size).toBe(10);
    expect(sampleDates(long.sessions, 10, 20261215)).toEqual(dates);

    const pack = buildReplayPack(long.document);
    for (const date of dates) {
      const session = pack.sessions.find((row) => row.session_date === date);
      const expected = long.navBySession.get(date);
      expect(session).toBeDefined();
      expect(session?.nav).toBe(expected?.nav);
      expect(session?.cash).toBe(expected?.cash);
      expect(session?.equity).toBe(expected?.equity);
      expect(session?.buying_power).toBe(expected?.buying_power);
      expect(session?.nav_row_id).toBe(expected?.row_id);
      expect(session?.spy).toBe(expected?.spy);
      expect(session?.spy_row_id).toBe(`SPY:${date}`);
    }
    const today = pack.sessions[pack.sessions.length - 1];
    const last = long.navBySession.get(today?.session_date ?? '');
    expect(pack.today?.nav).toBe(last?.nav);
    expect(pack.today?.cash).toBe(last?.cash);
    expect(pack.today?.equity).toBe(last?.equity);
    expect(pack.today?.buying_power).toBe(last?.buying_power);
    expect(pack.today?.row_id).toBe(last?.row_id);
  });
});

type ExpectedPrint = {
  nav: number;
  cash: number;
  equity: number;
  buying_power: number;
  row_id: string;
  spy: number;
};

type LongBook = {
  document: ChronoscopeDocument;
  sessions: string[];
  navBySession: Map<string, ExpectedPrint>;
};

function longBook(count: number): LongBook {
  const sessions = tradingDaysBetween('2026-01-05', '2027-12-31').slice(0, count);
  const ledger = emptyLedger();
  const navBySession = new Map<string, ExpectedPrint>();
  sessions.forEach((session, index) => {
    const at = `${session}T20:00:00.000Z`;
    const rowId = `snap-${session}`;
    const nav = 10000 + index;
    const cash = 1000 + index;
    const equity = 9000;
    const buyingPower = 1000 + index;
    const spy = 400 + index;
    const print: SnapshotPrint = {
      row_id: rowId,
      at,
      at_ms: Date.parse(at),
      session_date: sessionOf(at),
      account_label: 'Agentic',
      nav: { value: nav, ref: { table: 'account_snapshots', row_id: rowId, column: 'total_value', observed_at: at } },
      cash: { value: cash, ref: { table: 'account_snapshots', row_id: rowId, column: 'cash', observed_at: at } },
      equity: { value: equity, ref: { table: 'account_snapshots', row_id: rowId, column: 'equity_value', observed_at: at } },
      buying_power: { value: buyingPower, ref: { table: 'account_snapshots', row_id: rowId, column: 'buying_power', observed_at: at } },
    };
    const close: SpyPrint = {
      row_id: `SPY:${session}`,
      session_date: session,
      at: `${session}T21:00:00.000Z`,
      at_ms: Date.parse(`${session}T21:00:00.000Z`),
      close: { value: spy, ref: { table: 'benchmark_closes', row_id: `SPY:${session}`, column: 'close', observed_at: `${session}T21:00:00.000Z` } },
      table: 'benchmark_closes',
    };
    ledger.snapshots.push(print);
    ledger.benchmarks.push(close);
    navBySession.set(session, { nav, cash, equity, buying_power: buyingPower, row_id: rowId, spy });
  });
  const last = sessions[sessions.length - 1] ?? '2026-01-05';
  return {
    document: {
      source: 'chronoscope_ledger',
      generated_at: `${last}T20:00:00.000Z`,
      ledger,
      skipped_rows: 0,
    },
    sessions,
    navBySession,
  };
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleDates(dates: string[], count: number, seed: number): string[] {
  const pool = dates.slice();
  const next = mulberry32(seed);
  const picked: string[] = [];
  const take = Math.min(count, pool.length);
  while (picked.length < take) {
    const index = Math.floor(next() * pool.length);
    const [date] = pool.splice(index, 1);
    if (date) picked.push(date);
  }
  return picked;
}
