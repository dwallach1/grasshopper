import { describe, expect, test } from 'bun:test';

import fixture from './__fixtures__/desk-2026-12-14.json';
import { buildHome, parseDeskText } from './index';
import { diffLook, lookOf, parseLook } from './look';
import type { HomeModel } from './types';

function home(): HomeModel {
  const parsed = parseDeskText(JSON.stringify(fixture));
  if (!parsed.ok) throw new Error(parsed.reason);
  return buildHome(parsed.bundle, { now: '2026-12-15T05:00:00Z', lastSeenAt: null });
}

describe('since you looked', () => {
  test('no prior look is no diff, not an empty diff', () => {
    expect(diffLook(null, home())).toBeNull();
  });

  test('same bundle twice is empty and never claims a NAV move', () => {
    const h = home();
    const diff = diffLook(lookOf(h, '2026-12-15T01:00:00Z'), h);
    expect(diff?.empty).toBe(true);
    expect(diff?.navDelta).toBeNull();
  });

  test('line raise, a close and an open, from stored values only', () => {
    const h = home();
    const prior = lookOf(h, '2026-12-14T17:00:00Z');
    const mco = prior.lots.find((lot) => lot.symbol === 'MCO');
    if (mco === undefined) throw new Error('MCO missing');
    const edited = {
      ...prior,
      generatedAt: '2026-12-14T17:00:00Z',
      nav: 4700,
      lots: [
        ...prior.lots.filter((lot) => lot.symbol !== 'MCO' && lot.symbol !== 'AAPL'),
        { ...mco, line: 460 },
        { symbol: 'CIFR', lotId: 'f06c1728', line: 10, distance: 3, stage: 'none' as const },
      ],
    };
    const diff = diffLook(parseLook(JSON.stringify(edited)), h);
    expect(diff?.navDelta).toBe(17);
    expect(diff?.opened).toEqual(['AAPL']);
    expect(diff?.closed).toEqual(['CIFR']);
    expect(diff?.lines).toEqual([{ symbol: 'MCO', from: 460, to: 465.2 }]);
    expect(diff?.empty).toBe(false);
  });

  test('a missing NAV on either side is no signal, not zero', () => {
    const h = home();
    const prior = { ...lookOf(h, '2026-12-14T17:00:00Z'), generatedAt: 'older', nav: null };
    expect(diffLook(prior, h)?.navDelta).toBeNull();
  });

  test('garbage in storage is ignored', () => {
    expect(parseLook('{')).toBeNull();
    expect(parseLook(JSON.stringify({ v: 9, at: 'x' }))).toBeNull();
  });
});
