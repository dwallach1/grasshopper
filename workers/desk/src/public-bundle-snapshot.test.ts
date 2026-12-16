import { describe, expect, test } from 'bun:test';

import { bundleIsFresh, usableBundlePayload } from '../../../supabase/functions/desk-public-rest/bundle-cache';
import { DESK_REST_CONCURRENCY, handleBundle, handleRaw, resetDeskRestSlots } from '../../../supabase/functions/desk-public-rest/index';
import { buildRaw, RAW_SOURCES, scrubRaw } from '../../../supabase/functions/desk-public-rest/raw';

function installDenoEnv(): void {
  (globalThis as { Deno?: { env: { get: (key: string) => string | undefined } } }).Deno = {
    env: {
      get: (key: string) => {
        if (key === 'SUPABASE_URL') return 'https://ledger.test';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service-role-test';
        return undefined;
      },
    },
  };
}

type Call = { url: string; method: string };

async function withLedger<T>(answer: (url: string) => Response | Promise<Response>, run: (calls: Call[]) => Promise<T>): Promise<T> {
  installDenoEnv();
  resetDeskRestSlots();
  const original = globalThis.fetch;
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method || 'GET' });
    return answer(url);
  }) as typeof fetch;
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = original;
    resetDeskRestSlots();
  }
}

const empty = () => Response.json([]);

describe('desk_public_bundle is retired: reads never write', () => {
  test('a ready payload is a book, and an empty object is not', () => {
    expect(usableBundlePayload({ theses: [], positions: [] })).toBe(true);
    expect(usableBundlePayload({})).toBe(false);
    expect(bundleIsFresh(new Date().toISOString())).toBe(true);
    expect(bundleIsFresh('not-a-time')).toBe(false);
  });

  test('/bundle is computed on read: GETs only, no desk_public_bundle, no refresh claim', async () => {
    await withLedger(empty, async (calls) => {
      const response = await handleBundle('public');
      expect(response.status).toBe(200);
      const body = await response.json() as { generated_at: string };
      expect(Number.isFinite(Date.parse(body.generated_at))).toBe(true);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
      expect(calls.some((c) => c.url.includes('desk_public_bundle'))).toBe(false);
      expect(calls.some((c) => c.url.includes('claim_desk_public_refresh'))).toBe(false);
    });
  });

  test('a core miss is a 503, never an empty book', async () => {
    await withLedger((url) => (url.includes('/rest/v1/position_episodes') ? new Response('boom', { status: 500 }) : empty()), async () => {
      const response = await handleBundle('public');
      expect(response.status).toBe(503);
    });
  });

  test('the function source holds no cache-table read or write', async () => {
    const dir = new URL('../../../supabase/functions/desk-public-rest/', import.meta.url);
    const fn = await Bun.file(new URL('index.ts', dir)).text();
    const cache = await Bun.file(new URL('bundle-cache.ts', dir)).text();
    for (const src of [fn, cache]) {
      expect(src).not.toContain('rest/v1/desk_public_bundle');
      expect(src).not.toContain('claim_desk_public_refresh');
      expect(src).not.toContain('mark_desk_public_refresh_failed');
    }
    expect(fn).toContain('DESK_REST_CONCURRENCY = 4');
    expect(DESK_REST_CONCURRENCY).toBe(4);
    const allowed = fn.slice(fn.indexOf('const ALLOWED_TABLES'), fn.indexOf(']);', fn.indexOf('const ALLOWED_TABLES')));
    expect(allowed).not.toContain('desk_public_bundle');
    for (const src of RAW_SOURCES) expect(allowed).toContain("'" + src.table + "'");
  });
});

describe('/raw (desk.raw.v3)', () => {
  const rows: Record<string, unknown[]> = {
    position_episodes: [{ id: 'e1', symbol: 'AVGO' }, { id: 'e2', symbol: 'PLTR' }],
    trade_intents: [{ id: 'i1', symbol: 'AVGO' }, { id: 'i2', symbol: 'PLTR' }],
    broker_fills: [{ id: 'f1', trade_intent_id: 'i1' }, { id: 'f2', trade_intent_id: 'i2' }],
    trade_outcomes: [{ id: 'o1', instrument: 'PLTR' }, { id: 'o2', instrument: 'JBL' }],
    agent_narration: [{ id: 'n1', text: 'JBL beat', symbol: null }, { id: 'n2', text: 'PLTR window', symbol: null }],
  };
  const tableOf = (q: string) => q.split('?')[0] ?? '';

  test('scrubs PLTR rows, PLTR text and orphan fills', async () => {
    const out = await buildRaw(async (q) => rows[tableOf(q)] ?? [], Date.parse('2026-12-16T21:00:00Z'));
    expect(out.schema).toBe('desk.raw.v3');
    expect(out.tables.position_episodes!.map((r) => r.id)).toEqual(['e1']);
    expect(out.tables.broker_fills!.map((r) => r.id)).toEqual(['f1']);
    expect(out.tables.trade_outcomes!.map((r) => r.id)).toEqual(['o2']);
    expect(out.tables.agent_narration!.map((r) => r.id)).toEqual(['n1']);
    expect(Object.keys(out.tables)).toEqual(RAW_SOURCES.map((s) => s.table));
    expect(scrubRaw({ catalysts: [{ symbol: 'PLTR' }, { symbol: 'KMX' }] }).catalysts).toEqual([{ symbol: 'KMX' }]);
  });

  test('redacts PLTR and Palantir in desk_rules prose and keeps the rules', () => {
    const out = scrubRaw({
      desk_rules: [
        { rule_id: 'deployment-philosophy-60-80', title: 'Deployment philosophy', purpose: 'Deploy with velocity.', mechanism: 'Never margin, never PLTR, equities only.', status: 'in_force', ruling_summary: 'Approved.' },
        { rule_id: 'old', title: 'pltr rule', purpose: 'Palantir shares.', mechanism: null, status: 'repealed', ruling_summary: 'See PALANTIR filing.' },
        { rule_id: 'clean', title: 'Ratchet', purpose: null, mechanism: 'PLTRX and Palantirs stay as written.', status: 'in_force', ruling_summary: null },
      ],
    }).desk_rules!;
    expect(out.map((r) => r.rule_id)).toEqual(['deployment-philosophy-60-80', 'old', 'clean']);
    expect(out[0]!.mechanism).toBe('Never margin, never restricted symbol, equities only.');
    expect(out[0]!.status).toBe('in_force');
    expect(out[1]!.title).toBe('restricted symbol rule');
    expect(out[1]!.purpose).toBe('restricted symbol shares.');
    expect(out[1]!.ruling_summary).toBe('See restricted symbol filing.');
    expect(out[1]!.mechanism).toBeNull();
    expect(out[2]!.mechanism).toBe('PLTRX and Palantirs stay as written.');
    expect(JSON.stringify(out)).not.toMatch(/\b(pltr|palantir)\b/i);
  });

  test('every query is scoped: 7638 book, explicit columns, PLTR filtered at the source', () => {
    for (const src of RAW_SOURCES) {
      const q = src.query('2026-12-16');
      expect(q).not.toContain('select=*');
      expect(q).toContain('select=');
    }
    const q = Object.fromEntries(RAW_SOURCES.map((s) => [s.table, s.query('2026-12-16')]));
    expect(q.account_snapshots).toContain('7638');
    expect(q.portfolio_exposure).toContain('account_last4=eq.7638');
    expect(q.position_episodes).toContain('account_key=eq.agentic-7638');
    expect(q.trade_outcomes).toContain('account_key=eq.robinhood_agentic_7638');
    expect(q.trade_outcomes).toContain('is_paper=eq.false');
    expect(q.agent_narration).toContain('published=eq.true');
    for (const t of ['portfolio_exposure', 'position_episodes', 'trade_intents', 'lot_risk_state', 'catalysts']) expect(q[t]).toContain('symbol=neq.PLTR');
    expect(q.catalysts).toContain('event_date=gte.2026-12-13');
  });

  test('an optional miss is named; a core miss throws', async () => {
    const soft = await buildRaw(async (q) => { if (tableOf(q) === 'runs') throw new Error('runs:500'); return []; });
    expect(soft.missing.runs).toBe('runs:500');
    expect(soft.tables.runs).toEqual([]);
    await expect(buildRaw(async (q) => { if (tableOf(q) === 'account_snapshots') throw new Error('x'); return []; })).rejects.toThrow('raw_core_unavailable:account_snapshots');
  });

  test('handleRaw reads with GET only and sets an edge-cacheable header', async () => {
    await withLedger(empty, async (calls) => {
      const response = await handleRaw();
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=30, stale-while-revalidate=120');
      expect(calls.every((c) => c.method === 'GET' && c.url.startsWith('https://ledger.test/rest/v1/'))).toBe(true);
      expect(calls.length).toBe(RAW_SOURCES.length);
    });
  });
});
