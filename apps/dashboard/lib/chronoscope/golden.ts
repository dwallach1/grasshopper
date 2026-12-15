import { instantMs, sessionCloseIso, sessionOf } from './sessions';
import type {
  ChronoscopeDocument,
  ChronoscopeLedger,
  TracedNumber,
} from './types';
import { emptyLedger } from './types';

function atMs(iso: string): number {
  const ms = instantMs(iso);
  if (ms === null) throw new Error(`golden timestamp ${iso}`);
  return ms;
}

function traced(value: number, table: string, rowId: string, column: string, observedAt: string): TracedNumber {
  return { value, ref: { table, row_id: rowId, column, observed_at: observedAt } };
}

const MON = '2026-12-14T15:00:00.000Z';
const FILL_AAPL = '2026-12-14T15:30:00.000Z';
const NARRATION_AT = '2026-12-14T18:00:00.000Z';
const WED = '2026-12-16T15:00:00.000Z';
const THU = '2026-12-17T20:00:00.000Z';
const LESSON_AT = '2026-12-17T20:30:00.000Z';
const FIRST_FILL = '2026-12-01T15:00:00.000Z';
const BEST_AT = '2026-12-10T21:00:00.000Z';
const WORST_AT = '2026-12-11T21:00:00.000Z';

const NARRATION = `${'Bought AAPL against the line. '.repeat(12)}Still here.`;

/** A small stored book: three NAV prints, a missing Tuesday, SPY, a fill, and today's exposure. */
export function goldenLedger(): ChronoscopeLedger {
  const ledger = emptyLedger();
  ledger.snapshots = [
    {
      row_id: 'snap-mon',
      at: MON,
      at_ms: atMs(MON),
      session_date: sessionOf(MON),
      account_label: 'Agentic',
      nav: traced(10000, 'account_snapshots', 'snap-mon', 'total_value', MON),
      cash: traced(4000, 'account_snapshots', 'snap-mon', 'cash', MON),
      equity: traced(6000, 'account_snapshots', 'snap-mon', 'equity_value', MON),
      buying_power: traced(3500, 'account_snapshots', 'snap-mon', 'buying_power', MON),
    },
    {
      row_id: 'snap-wed',
      at: WED,
      at_ms: atMs(WED),
      session_date: sessionOf(WED),
      account_label: 'Agentic',
      nav: traced(8000, 'account_snapshots', 'snap-wed', 'total_value', WED),
      cash: traced(4200, 'account_snapshots', 'snap-wed', 'cash', WED),
      equity: traced(3800, 'account_snapshots', 'snap-wed', 'equity_value', WED),
      buying_power: traced(4200, 'account_snapshots', 'snap-wed', 'buying_power', WED),
    },
    {
      row_id: 'snap-thu',
      at: THU,
      at_ms: atMs(THU),
      session_date: sessionOf(THU),
      account_label: 'Agentic',
      nav: traced(12000, 'account_snapshots', 'snap-thu', 'total_value', THU),
      cash: traced(5000, 'account_snapshots', 'snap-thu', 'cash', THU),
      equity: traced(7000, 'account_snapshots', 'snap-thu', 'equity_value', THU),
      buying_power: traced(5000, 'account_snapshots', 'snap-thu', 'buying_power', THU),
    },
  ];
  ledger.fills = [
    {
      row_id: 'fill-first',
      at: FIRST_FILL,
      at_ms: atMs(FIRST_FILL),
      session_date: sessionOf(FIRST_FILL),
      symbol: 'MSFT',
      side: 'buy',
      quantity: traced(2, 'broker_fills', 'fill-first', 'quantity', FIRST_FILL),
      price: traced(50, 'broker_fills', 'fill-first', 'price', FIRST_FILL),
    },
    {
      row_id: 'fill-aapl',
      at: FILL_AAPL,
      at_ms: atMs(FILL_AAPL),
      session_date: sessionOf(FILL_AAPL),
      symbol: 'AAPL',
      side: 'buy',
      quantity: traced(10, 'broker_fills', 'fill-aapl', 'quantity', FILL_AAPL),
      price: traced(100, 'broker_fills', 'fill-aapl', 'price', FILL_AAPL),
    },
  ];
  ledger.episodes = [
    {
      row_id: 'ep-aapl',
      symbol: 'AAPL',
      status: 'open',
      quantity: traced(10, 'position_episodes', 'ep-aapl', 'quantity', FILL_AAPL),
      average_cost: traced(100, 'position_episodes', 'ep-aapl', 'average_cost', FILL_AAPL),
      line: traced(90, 'position_episodes', 'ep-aapl', 'invalidation_price', FILL_AAPL),
      opened_at: FILL_AAPL,
      opened_ms: atMs(FILL_AAPL),
      closed_at: null,
      closed_ms: null,
    },
  ];
  ledger.benchmarks = [
    spy('2026-12-14', 500),
    spy('2026-12-16', 490),
    spy('2026-12-17', 510),
  ];
  ledger.lot_marks = [
    lotMark('ep-aapl', 'AAPL', '2026-12-14', 101, 100),
    lotMark('ep-aapl', 'AAPL', '2026-12-16', 79, null),
  ];
  ledger.narration = [
    {
      row_id: 'narr-1',
      at: NARRATION_AT,
      at_ms: atMs(NARRATION_AT),
      session_date: sessionOf(NARRATION_AT),
      kind: 'decision',
      text: NARRATION,
    },
  ];
  ledger.lessons = [
    {
      row_id: 'lesson-1',
      at: LESSON_AT,
      at_ms: atMs(LESSON_AT),
      session_date: sessionOf(LESSON_AT),
      lesson_type: 'postmortem',
      summary: 'The line was the trade.',
    },
  ];
  ledger.passes = [
    {
      row_id: 'pass-1',
      at: '2026-12-14T16:00:00.000Z',
      at_ms: atMs('2026-12-14T16:00:00.000Z'),
      session_date: '2026-12-14',
      symbol: 'NVDA',
      reason: 'too extended',
      table: 'decision_candidates',
    },
  ];
  ledger.outcomes = [
    {
      row_id: 'out-best',
      at: BEST_AT,
      at_ms: atMs(BEST_AT),
      session_date: sessionOf(BEST_AT),
      symbol: 'MSFT',
      realized_pnl: traced(250, 'trade_outcomes', 'out-best', 'realized_pnl', BEST_AT),
    },
    {
      row_id: 'out-worst',
      at: WORST_AT,
      at_ms: atMs(WORST_AT),
      session_date: sessionOf(WORST_AT),
      symbol: 'XYZ',
      realized_pnl: traced(-40, 'trade_outcomes', 'out-worst', 'realized_pnl', WORST_AT),
    },
  ];
  ledger.exposures = [
    {
      row_id: `${THU}|AAPL|7638`,
      symbol: 'AAPL',
      session_date: sessionOf(THU),
      at: THU,
      at_ms: atMs(THU),
      quantity: traced(10, 'portfolio_exposure', `${THU}|AAPL|7638`, 'quantity', THU),
      average_cost: traced(100, 'portfolio_exposure', `${THU}|AAPL|7638`, 'average_buy_price', THU),
      mark: traced(120, 'portfolio_exposure', `${THU}|AAPL|7638`, 'last_price', THU),
    },
  ];
  return ledger;
}

function spy(session: string, close: number) {
  const at = sessionCloseIso(session);
  return {
    row_id: `SPY:${session}`,
    session_date: session,
    at,
    at_ms: atMs(at),
    close: traced(close, 'benchmark_closes', `SPY:${session}`, 'close', at),
    table: 'benchmark_closes',
  };
}

function lotMark(episodeId: string, symbol: string, session: string, close: number, prev: number | null) {
  const at = sessionCloseIso(session);
  const rowId = `${episodeId}:${session}`;
  return {
    row_id: rowId,
    episode_id: episodeId,
    symbol,
    session_date: session,
    at,
    at_ms: atMs(at),
    open: null,
    high: null,
    low: null,
    close: traced(close, 'lot_daily_marks', rowId, 'close', at),
    prev_close: prev === null ? null : traced(prev, 'lot_daily_marks', rowId, 'prev_close', at),
    day_change_pct: null,
  };
}

export function goldenDocument(): ChronoscopeDocument {
  return {
    source: 'chronoscope_ledger',
    generated_at: THU,
    ledger: goldenLedger(),
    skipped_rows: 0,
  };
}

export const GOLDEN_TODAY = {
  nav: 12000,
  cash: 5000,
  equity: 7000,
  buying_power: 5000,
  row_id: 'snap-thu',
  spy: 510,
} as const;

export const GOLDEN_NARRATION = NARRATION;
