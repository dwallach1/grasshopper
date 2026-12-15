import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { main, packPaths } from './build.ts';

const BUNDLE = {
  generated_at: '2026-12-17T20:00:00.000Z',
  snapshots: [
    {
      id: 'snap-thu',
      observed_at: '2026-12-17T20:00:00.000Z',
      account_label: 'Agentic',
      total_value: 12000,
      equity_value: 7000,
      cash: 5000,
      buying_power: 5000,
      source: 'robinhood_mcp',
    },
  ],
  benchmarks: [{ symbol: 'SPY', session_date: '2026-12-17', close: 510 }],
};

describe('replay-pack cli', () => {
  test('writes a pack whose today block matches the stored snapshot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronoscope-'));
    const input = join(dir, 'bundle.json');
    const output = join(dir, 'pack.json');
    writeFileSync(input, JSON.stringify(BUNDLE));
    const report = packPaths(input, output);
    expect(report.over_budget).toBe(false);
    expect(report.wrote).toBe(output);
    const pack = JSON.parse(readFileSync(output, 'utf8')) as {
      today: { nav: number; cash: number; equity: number; buying_power: number; row_id: string; spy: number };
    };
    expect(pack.today.nav).toBe(12000);
    expect(pack.today.cash).toBe(5000);
    expect(pack.today.equity).toBe(7000);
    expect(pack.today.buying_power).toBe(5000);
    expect(pack.today.row_id).toBe('snap-thu');
    expect(pack.today.spy).toBe(510);
    expect(main([input, '--out', output])).toBe(0);
  });

  test('asks for both paths', () => {
    expect(main([])).toBe(2);
  });
});
