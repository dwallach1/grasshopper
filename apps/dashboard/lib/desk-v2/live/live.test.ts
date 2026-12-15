import { describe, expect, test } from 'bun:test';

import deskFixture from '../__fixtures__/desk-2026-12-14.json';
import tideFixture from '../../../components/v2/tide/__fixtures__/tide-history-2026-12-14.json';
import { asRecord, isRestrictedRow, lotExtrasFromDesk, mindHistoryFromDesk, parseJson, tideHistoryFromDesk } from './merge';
import { FIXTURE_BASES } from './bases';
import { projectV2 as project, type HomePayload, type LotPayload, type TidePayload, type V2Query } from './project';

const projectV2 = (view: string, desk: string, query: V2Query, now: string) => project(view, desk, query, now, FIXTURE_BASES);

const text = JSON.stringify(deskFixture);
const NOW = '2026-12-15T05:00:00.000Z';

function body<T>(view: string, query: Record<string, string> = {}): T {
  const out = projectV2(view, text, query, NOW);
  expect(out.status).toBe(200);
  // SAFETY: status 200 means projectV2 built this view's payload.
  return out.body as T;
}

describe('live v2 projection over the published bundle', () => {
  test('home keeps the 12/14 close and only the eight open lots', () => {
    const home = body<HomePayload>('home').home;
    expect(home.figures.nav).toBe('$4,717.00');
    expect(home.lots.map((lot) => lot.symbol).sort()).toEqual(['AAPL', 'AMGN', 'AVGO', 'COST', 'DIS', 'JNJ', 'MCK', 'MCO']);
    expect(JSON.stringify(home)).not.toMatch(/PLTR|palantir/i);
  });

  test('first stored session is Mon Aug 24', () => {
    expect(body<HomePayload>('home').firstSession).toBe('2026-08-24');
  });

  test('since uses the last look', () => {
    const since = body<HomePayload>('home', { since: '2026-12-14T12:00:00Z' }).home.since;
    expect(since.lastSeenAt).toBe('2026-12-14T12:00:00.000Z');
  });

  test('closed CIFR never opens as live', () => {
    const out = projectV2('lot', text, { symbol: 'CIFR' }, NOW);
    if (out.status !== 200) return;
    // SAFETY: status 200 means projectV2 built the lot payload.
    const page = (out.body as LotPayload).page;
    expect(page.state).toBe('closed');
  });

  test('PLTR has no lot page and unknown views 404', () => {
    expect(projectV2('lot', text, { symbol: 'PLTR' }, NOW).status).toBe(404);
    expect(projectV2('nope', text, {}, NOW).status).toBe(404);
    expect(projectV2('home', '{', {}, NOW).status).toBe(503);
  });

  test('tide lands on the stored peak and close count', () => {
    const tide = body<TidePayload>('tide');
    expect(tide.pack.peak?.nav).toBeCloseTo(6098.5565, 3);
    expect(tide.pack.peak?.date).toBe('2026-09-08');
    expect(tide.pack.sessions[0]?.date).toBe('2026-08-24');
    expect(tide.pack.closesTotal).toBe(35);
  });

  test('merge withholds restricted rows and keeps fixture-only columns', () => {
    const desk = { generated_at: 'x', orrery: { timeline: [{ kind: 'pass', ref_table: 'decision_candidates', ref_id: 'p1', at: '2026-12-15T00:00:00Z', symbol: 'PLTR', detail: 'PLTR pass' }] }, lessons: [{ id: 999, created_at: '2026-12-15T00:00:00Z', summary: 'Palantir note' }] };
    const tide = tideHistoryFromDesk(desk, tideFixture);
    expect(JSON.stringify(tide.voice)).not.toMatch(/PLTR|palantir/i);
    expect(isRestrictedRow({ a: 'x', b: ['PLTR'] })).toBe(true);
    const mind = mindHistoryFromDesk({ tests: [{ id: 1, status: 'killed' }] }, { tests: [{ id: 1, status: 'placeholder', total_return: 11.2 }] });
    expect(mind.tests).toEqual([{ id: 1, status: 'killed', total_return: 11.2 }]);
    const extras = lotExtrasFromDesk({ orrery: { session_marks: [{ decision_id: 'd', sessions: 1, close: 2 }] } }, { decision_session_marks: [{ decision_id: 'd', sessions: 1, close: 1 }] });
    expect(extras.decision_session_marks).toEqual([{ decision_id: 'd', sessions: 1, close: 2 }]);
  });
});

describe('open-episode filter (harvested from PR #244)', () => {
  test('a position still marked open but with a stored closed_at is not a live lot', () => {
    const desk = asRecord(parseJson(text) ?? undefined);
    const positions = desk?.positions;
    const mco = Array.isArray(positions) ? positions.map(asRecord).find((row) => row?.symbol === 'MCO' && row.status === 'open') : undefined;
    expect(mco).toBeDefined();
    if (mco) mco.closed_at = '2026-12-14T21:00:00.000Z';
    const out = project('home', JSON.stringify(desk), {}, NOW, FIXTURE_BASES);
    expect(out.status).toBe(200);
    // SAFETY: status 200 means projectV2 built the home payload.
    const symbols = (out.body as HomePayload).home.lots.map((lot) => lot.symbol);
    expect(symbols).not.toContain('MCO');
    expect(symbols.length).toBe(7);
  });
});
