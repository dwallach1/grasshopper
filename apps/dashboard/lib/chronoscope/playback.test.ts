import { describe, expect, test } from 'bun:test';

import { GOLDEN_NARRATION, GOLDEN_TODAY, goldenLedger } from './golden';
import { finalFrame, playbackAt, stepIndex } from './playback';
import { buildTimeline } from './timeline';
import { emptyLedger } from './types';
import type { DailyPrint, SnapshotPrint } from './types';

describe('chronoscope playback', () => {
  const timeline = buildTimeline(goldenLedger());

  test('the final frame equals the latest stored totals exactly', () => {
    const frame = finalFrame(timeline);
    expect(frame).not.toBeNull();
    if (!frame) return;
    expect(frame.held).toBe(false);
    expect(frame.book_gap).toBeNull();
    expect(frame.nav?.value).toBe(GOLDEN_TODAY.nav);
    expect(frame.cash?.value).toBe(GOLDEN_TODAY.cash);
    expect(frame.equity?.value).toBe(GOLDEN_TODAY.equity);
    expect(frame.buying_power?.value).toBe(GOLDEN_TODAY.buying_power);
    expect(frame.nav?.ref.table).toBe('account_snapshots');
    expect(frame.nav?.ref.row_id).toBe(GOLDEN_TODAY.row_id);
    expect(frame.nav?.ref.column).toBe('total_value');
    expect(frame.spy?.value).toBe(GOLDEN_TODAY.spy);
    expect(frame.spy?.ref.table).toBe('benchmark_closes');
    expect(frame.spy?.ref.row_id).toBe('SPY:2026-12-17');
  });

  test('a later event still shows those totals, cited to the snapshot row', () => {
    const last = playbackAt(timeline, timeline.events.length - 1);
    expect(last.nav?.value).toBe(GOLDEN_TODAY.nav);
    expect(last.cash?.value).toBe(GOLDEN_TODAY.cash);
    expect(last.equity?.value).toBe(GOLDEN_TODAY.equity);
    expect(last.buying_power?.value).toBe(GOLDEN_TODAY.buying_power);
    expect(last.nav?.ref.row_id).toBe(GOLDEN_TODAY.row_id);
    expect(last.held).toBe(true);
  });

  test('never blends NAV between prints', () => {
    const stored = new Set(timeline.prints.map((print) => print.nav.value));
    const gaps = new Set(timeline.gap_sessions);
    for (let index = 0; index < timeline.events.length; index += 1) {
      const frame = playbackAt(timeline, index);
      if (gaps.has(frame.playhead_session)) {
        expect(frame.nav).toBeNull();
        expect(frame.book_gap).not.toBeNull();
        continue;
      }
      if (frame.nav === null) continue;
      expect(stored.has(frame.nav.value)).toBe(true);
      expect(frame.nav.value).not.toBe(9000);
    }
    for (const unit of [0, 0.25, 0.5, 0.75, 1]) {
      const frame = playbackAt(timeline, stepIndex(unit, timeline.events.length));
      if (frame.nav !== null) expect(stored.has(frame.nav.value)).toBe(true);
    }
  });

  test('Tuesday is a gap: no carried NAV and no carried SPY', () => {
    const gap = timeline.events.findIndex((event) => event.id === 'gap:book:2026-12-15');
    const frame = playbackAt(timeline, gap);
    expect(frame.nav).toBeNull();
    expect(frame.cash).toBeNull();
    expect(frame.equity).toBeNull();
    expect(frame.buying_power).toBeNull();
    expect(frame.spy).toBeNull();
    expect(frame.book_gap).toBe('no account_snapshots or book_daily_state for this session');
    expect(frame.spy_gap).toBe('no benchmark_closes for this session');
    const aapl = frame.lots.find((lot) => lot.symbol === 'AAPL');
    expect(aapl?.mark).toBeNull();
    expect(aapl?.mark_gap).toBe(true);
  });

  test('lot marks stay on their session and today uses the exposure print', () => {
    const monday = playbackAt(timeline, timeline.events.findIndex((event) => event.id === 'lot_mark:lot_daily_marks:ep-aapl:2026-12-14'));
    const wednesday = playbackAt(timeline, timeline.events.findIndex((event) => event.id === 'snapshot:account_snapshots:snap-wed'));
    const today = finalFrame(timeline);
    expect(monday.lots.find((lot) => lot.symbol === 'AAPL')?.mark?.value).toBe(101);
    expect(monday.lots.find((lot) => lot.symbol === 'AAPL')?.day_change_pct).toBeNull();
    expect(wednesday.lots.find((lot) => lot.symbol === 'AAPL')?.mark?.value).toBe(79);
    expect(wednesday.lots.find((lot) => lot.symbol === 'AAPL')?.mark?.ref.table).toBe('lot_daily_marks');
    expect(today?.lots.find((lot) => lot.symbol === 'AAPL')?.mark?.value).toBe(120);
    expect(today?.lots.find((lot) => lot.symbol === 'AAPL')?.mark?.ref.table).toBe('portfolio_exposure');
  });

  test('narration holds the stored sentence and does not rewrite it', () => {
    const spoken = playbackAt(timeline, timeline.events.findIndex((event) => event.id === 'narration:agent_narration:narr-1'));
    expect(spoken.voice?.held).toBe(false);
    expect(spoken.voice?.text).toBe(GOLDEN_NARRATION);
    const later = finalFrame(timeline);
    expect(later?.voice?.held).toBe(true);
    expect(later?.voice?.text).toBe(GOLDEN_NARRATION);
    expect(later?.voice?.ref.row_id).toBe('narr-1');
  });

  test('an empty book has no final totals', () => {
    expect(finalFrame(buildTimeline(emptyLedger()))).toBeNull();
  });

  test('a same-day daily nav does not average with the snapshot', () => {
    const ledger = emptyLedger();
    ledger.snapshots = [snapshot('snap', '2026-12-14T15:00:00.000Z', 100)];
    ledger.daily = [daily('2026-12-14', 80)];
    const frame = finalFrame(buildTimeline(ledger));
    expect(frame?.nav?.value).toBe(100);
    expect(frame?.nav?.ref.table).toBe('account_snapshots');
    expect(buildTimeline(ledger).conflicts).toHaveLength(1);
  });
});

function snapshot(id: string, at: string, nav: number): SnapshotPrint {
  return {
    row_id: id,
    at,
    at_ms: Date.parse(at),
    session_date: '2026-12-14',
    account_label: 'Agentic',
    nav: { value: nav, ref: { table: 'account_snapshots', row_id: id, column: 'total_value', observed_at: at } },
    cash: { value: 40, ref: { table: 'account_snapshots', row_id: id, column: 'cash', observed_at: at } },
    equity: { value: 60, ref: { table: 'account_snapshots', row_id: id, column: 'equity_value', observed_at: at } },
    buying_power: { value: 40, ref: { table: 'account_snapshots', row_id: id, column: 'buying_power', observed_at: at } },
  };
}

function daily(session: string, nav: number): DailyPrint {
  const at = `${session}T21:00:00.000Z`;
  return {
    row_id: `quantanamo:${session}`,
    at,
    at_ms: Date.parse(at),
    session_date: session,
    steward: 'quantanamo',
    nav: { value: nav, ref: { table: 'book_daily_state', row_id: `quantanamo:${session}`, column: 'nav', observed_at: at } },
    cash: { value: 10, ref: { table: 'book_daily_state', row_id: `quantanamo:${session}`, column: 'cash', observed_at: at } },
    deployed_pct: null,
    hwm: null,
    drawdown_pct: null,
    realized_pnl_day: null,
    spy: { value: 99, ref: { table: 'book_daily_state', row_id: `quantanamo:${session}`, column: 'spy_close', observed_at: at } },
    lots: [],
  };
}
