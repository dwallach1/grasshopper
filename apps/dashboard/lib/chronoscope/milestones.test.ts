import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { goldenLedger } from './golden';
import { buildTimeline } from './timeline';
import { emptyLedger } from './types';
import type { FillPrint, SnapshotPrint } from './types';

describe('chronoscope milestones', () => {
  test('come from the stored rows, not a written-in date', () => {
    const source = readFileSync(new URL('./milestones.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    const timeline = buildTimeline(goldenLedger());
    const byKind = new Map(timeline.milestones.map((milestone) => [milestone.kind, milestone]));
    expect(byKind.get('first_trade')?.at).toBe('2026-12-01T15:00:00.000Z');
    expect(byKind.get('first_trade')?.event_id).toBe('fill:broker_fills:fill-first');
    expect(byKind.get('high_water')?.nav?.value).toBe(12000);
    expect(byKind.get('high_water')?.nav?.ref.row_id).toBe('snap-thu');
    expect(byKind.get('max_drawdown')?.drawdown_pct).toBe(-20);
    expect(byKind.get('max_drawdown')?.trough?.value).toBe(8000);
    expect(byKind.get('max_drawdown')?.peak?.value).toBe(10000);
    expect(byKind.get('max_drawdown')?.rows.map((row) => row.row_id).sort()).toEqual(['snap-mon', 'snap-wed']);
    expect(byKind.get('best_trade')?.realized_pnl?.value).toBe(250);
    expect(byKind.get('worst_trade')?.realized_pnl?.value).toBe(-40);
  });

  test('moves when the stored fill moves', () => {
    const ledger = emptyLedger();
    ledger.fills = [fill('fill-moved', '2026-06-02T15:00:00.000Z')];
    const timeline = buildTimeline(ledger);
    expect(timeline.milestones.find((milestone) => milestone.kind === 'first_trade')?.at).toBe('2026-06-02T15:00:00.000Z');
  });

  test('omits best and worst when no realized pnl is stored', () => {
    const ledger = emptyLedger();
    ledger.snapshots = [snapshot('only', '2026-12-14T15:00:00.000Z', 100)];
    const kinds = buildTimeline(ledger).milestones.map((milestone) => milestone.kind);
    expect(kinds).not.toContain('best_trade');
    expect(kinds).not.toContain('worst_trade');
  });
});

function fill(id: string, at: string): FillPrint {
  return {
    row_id: id,
    at,
    at_ms: Date.parse(at),
    session_date: at.slice(0, 10),
    symbol: 'MSFT',
    side: 'buy',
    quantity: { value: 1, ref: { table: 'broker_fills', row_id: id, column: 'quantity', observed_at: at } },
    price: { value: 10, ref: { table: 'broker_fills', row_id: id, column: 'price', observed_at: at } },
  };
}

function snapshot(id: string, at: string, nav: number): SnapshotPrint {
  return {
    row_id: id,
    at,
    at_ms: Date.parse(at),
    session_date: at.slice(0, 10),
    account_label: 'Agentic',
    nav: { value: nav, ref: { table: 'account_snapshots', row_id: id, column: 'total_value', observed_at: at } },
    cash: { value: 1, ref: { table: 'account_snapshots', row_id: id, column: 'cash', observed_at: at } },
    equity: { value: 1, ref: { table: 'account_snapshots', row_id: id, column: 'equity_value', observed_at: at } },
    buying_power: { value: 1, ref: { table: 'account_snapshots', row_id: id, column: 'buying_power', observed_at: at } },
  };
}
