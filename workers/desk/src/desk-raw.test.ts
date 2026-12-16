import { afterEach, describe, expect, test } from 'bun:test';

import { etagMatches, handleDeskRaw, RAW_FRESH_MS, RAW_STALE_MS, resetRawCache } from './desk-raw';
import { handleDeskApi } from './desk-api';

const env = {
  DESK_SUPABASE_URL: 'https://desk.example.test/functions/v1/desk-public-rest',
  DESK_READER_APIKEY: 'sb_publishable_test',
  DESK_READER_JWT: 'x.' + btoa(JSON.stringify({ role: 'desk_public_reader' })) + '.y',
};

const body = (n: number) => JSON.stringify({ schema: 'desk.raw.v3', generated_at: 't' + n, account: '7638', tables: { runs: [] }, missing: {} });

function mockUpstream(): { urls: string[]; restore: () => void; fail: (v: boolean) => void } {
  const original = globalThis.fetch;
  const urls: string[] = [];
  let failing = false;
  let n = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    await new Promise((r) => setTimeout(r, 5));
    if (failing) return new Response('down', { status: 503 });
    return new Response(body(++n), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { urls, restore: () => { globalThis.fetch = original; }, fail: (v) => { failing = v; } };
}

const req = (headers?: HeadersInit) => new Request('https://desk.test/api/desk/raw', { headers });

afterEach(() => resetRawCache());

describe('/api/desk/raw edge cache', () => {
  test('miss fetches /raw once; concurrent misses coalesce; then fresh hits do not touch Supabase', async () => {
    const up = mockUpstream();
    try {
      const t0 = Date.now();
      const [a, b] = await Promise.all([handleDeskRaw(req(), env, undefined, t0), handleDeskRaw(req(), env, undefined, t0)]);
      expect(up.urls).toEqual(['https://desk.example.test/functions/v1/desk-public-rest/raw']);
      expect(a.status).toBe(200);
      expect(a.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=30, stale-while-revalidate=120');
      expect(a.headers.get('etag')).toMatch(/^W\/"[0-9a-f]{24}"$/);
      expect(b.headers.get('etag')).toBe(a.headers.get('etag'));
      const c = await handleDeskRaw(req(), env, undefined, Date.now() + RAW_FRESH_MS / 2);
      expect(c.headers.get('x-desk-cache')).toBe('fresh');
      expect(up.urls.length).toBe(1);
    } finally {
      up.restore();
    }
  });

  test('If-None-Match answers 304 with no body', async () => {
    const up = mockUpstream();
    try {
      const first = await handleDeskRaw(req(), env);
      const etag = first.headers.get('etag')!;
      expect(etagMatches(etag.replace('W/', ''), etag)).toBe(true);
      const second = await handleDeskRaw(req({ 'If-None-Match': etag }), env);
      expect(second.status).toBe(304);
      expect(await second.text()).toBe('');
    } finally {
      up.restore();
    }
  });

  test('stale-while-revalidate: aged copy is served now, one refresh runs in waitUntil', async () => {
    const up = mockUpstream();
    try {
      await handleDeskRaw(req(), env);
      const work: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => { work.push(p); } };
      const aged = await handleDeskRaw(req(), env, ctx, Date.now() + RAW_FRESH_MS + 1000);
      expect(aged.headers.get('x-desk-cache')).toBe('stale-revalidate');
      expect(JSON.parse(await aged.text()).generated_at).toBe('t1');
      await Promise.all(work);
      expect(up.urls.length).toBe(2);
      const next = await handleDeskRaw(req(), env);
      expect(JSON.parse(await next.text()).generated_at).toBe('t2');
    } finally {
      up.restore();
    }
  });

  test('upstream down: last copy is served marked stale; nothing cached is 503', async () => {
    const up = mockUpstream();
    try {
      up.fail(true);
      expect((await handleDeskRaw(req(), env)).status).toBe(503);
      up.fail(false);
      await handleDeskRaw(req(), env);
      up.fail(true);
      const stale = await handleDeskRaw(req(), env, undefined, Date.now() + RAW_STALE_MS + 1000);
      expect(stale.status).toBe(200);
      expect(stale.headers.get('x-desk-stale')).toBe('1');
    } finally {
      up.restore();
    }
  });

  test('writes are 405 and the route is wired into the desk API', async () => {
    expect((await handleDeskRaw(new Request('https://desk.test/api/desk/raw', { method: 'POST' }), env)).status).toBe(405);
    const up = mockUpstream();
    try {
      const res = await handleDeskApi(req(), env);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-desk-schema')).toBe('desk.raw.v3');
    } finally {
      up.restore();
    }
  });
});
