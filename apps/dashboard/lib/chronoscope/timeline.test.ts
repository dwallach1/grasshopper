import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { goldenLedger } from './golden';
import { buildTimeline } from './timeline';
import { emptyLedger } from './types';
import type { SnapshotPrint } from './types';

describe('chronoscope timeline', () => {
  test('orders stored events and flags the missing Tuesday as a gap', () => {
    const timeline = buildTimeline(goldenLedger());
    const ids = timeline.events.map((event) => event.id);
    expect(ids[0]).toBe('fill:broker_fills:fill-first');
    expect(ids.indexOf('gap:book:2026-12-15')).toBeGreaterThan(ids.indexOf('snapshot:account_snapshots:snap-mon'));
    expect(ids.indexOf('gap:book:2026-12-15')).toBeLessThan(ids.indexOf('snapshot:account_snapshots:snap-wed'));
    expect(timeline.gap_sessions).toEqual(['2026-12-15']);
    expect(timeline.spy_gap_sessions).toEqual(['2026-12-15']);
    expect(timeline.today_index).toBe(ids.indexOf('snapshot:account_snapshots:snap-thu'));
  });

  test('a weekend and a known holiday are not gaps', () => {
    const ledger = emptyLedger();
    ledger.snapshots = [
      print('eve', '2026-12-24T15:00:00.000Z', 100),
      print('boxing', '2026-12-28T15:00:00.000Z', 110),
    ];
    const timeline = buildTimeline(ledger);
    expect(timeline.gap_sessions).toEqual([]);
    expect(timeline.events.some((event) => event.session_date === '2026-12-25')).toBe(false);
    expect(timeline.events.some((event) => event.session_date === '2026-12-26')).toBe(false);
  });

  test('does not import a renderer', () => {
    const source = readFileSync(new URL('./timeline.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from ['"]react|from ['"]three|requestAnimationFrame/);
  });
});

function print(id: string, at: string, nav: number): SnapshotPrint {
  const atMs = Date.parse(at);
  return {
    row_id: id,
    at,
    at_ms: atMs,
    session_date: at.slice(0, 10),
    account_label: 'Agentic',
    nav: { value: nav, ref: { table: 'account_snapshots', row_id: id, column: 'total_value', observed_at: at } },
    cash: { value: 1, ref: { table: 'account_snapshots', row_id: id, column: 'cash', observed_at: at } },
    equity: { value: nav - 1, ref: { table: 'account_snapshots', row_id: id, column: 'equity_value', observed_at: at } },
    buying_power: { value: 1, ref: { table: 'account_snapshots', row_id: id, column: 'buying_power', observed_at: at } },
  };
}
