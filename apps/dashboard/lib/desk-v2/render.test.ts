import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

import { TrustGlance } from '../../components/v2/truth/TrustGlance';
import { buildHome } from './home';
import { parseDeskText } from './parse';

const NOW = '2026-12-15T03:11:32.234Z';
const text = readFileSync(join(import.meta.dir, '__fixtures__/desk-2026-12-14.json'), 'utf8');

function model(lastSeenAt: string | null, dropWatchdog = false) {
  const parsed = parseDeskText(text);
  if (!parsed.ok) throw new Error(parsed.reason);
  const source = dropWatchdog ? { ...parsed.bundle, watchdog: null } : parsed.bundle;
  return buildHome(source, { now: NOW, lastSeenAt });
}

function glance(lastSeenAt: string | null, openNav: boolean, dropWatchdog = false): string {
  return renderToStaticMarkup(createElement(TrustGlance, {
    model: model(lastSeenAt, dropWatchdog),
    now: NOW,
    layout: 'phone',
    openNav,
  }));
}

describe('truth surface', () => {
  test('the open card names the ledger row behind NAV', () => {
    const html = glance('2026-12-14T20:00:00.000Z', true);
    expect(html).toContain('$4,717.00');
    expect(html).toContain('data-truth-card="open"');
    expect(html).toContain('current_nav');
    expect(html).toContain('agentic-7638');
    expect(html).toContain('robinhood_get_portfolio');
    expect(html).toContain('Since 12:00 PM');
    expect(html).toContain('AVGO line');
    expect(html).toContain('through Dec 11');
    expect(html).toContain('−5.66%');
    expect(html).not.toContain('−0.06%');
    expect(html).toContain('rules held 6/7');
    expect(html).toContain('data-lamp="earnings_seats"');
    expect(html).toContain('data-lamp-state="no_signal"');
    expect(html).toContain('no signal');
    expect(html).not.toContain('CIFR');
    expect(html).not.toContain('PLTR');
    expect(html).toContain('Risk-off Monday');
  });

  test('a missing watchdog renders hatched lamps and no invented card', () => {
    const html = glance(null, false, true);
    expect(html).toContain('data-lamp="lines"');
    expect(html).toContain('data-lamp-state="no_signal"');
    expect(html).not.toContain('data-truth-card="open"');
    const lines = html.match(/data-lamp="lines"[^>]*/)?.[0] ?? '';
    expect(lines).not.toContain('held');
  });
});
