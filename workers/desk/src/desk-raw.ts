/**
 * GET /api/desk/raw — desk.raw.v3 raw ledger rows, cached at the edge.
 *
 * The browser derives every view from these rows (apps/dashboard/lib/desk-v3).
 * Postgres is read at most once per colo per FRESH_MS (plus one coalesced
 * background refresh), and never written: there is no cache table.
 *
 *  - caches.default holds the last body for STALE_MS. Younger than FRESH_MS:
 *    served as is. Between FRESH_MS and STALE_MS: served stale while one
 *    background refresh runs (stale-while-revalidate; caches.default does not
 *    implement it, so it is done here). Older or missing: fetched inline.
 *  - ETag is a SHA-256 of the body; If-None-Match answers 304 with no body.
 *  - Concurrent misses in one isolate share a single upstream fetch.
 *  - If the upstream fails and any copy exists, it is served with X-Desk-Stale.
 */

import { DESK_API_HEADERS, type DeskBindings } from './desk-api';
import { liveReaderReady } from './desk-live';

export const RAW_PATH = '/api/desk/raw';
export const RAW_FRESH_MS = 30_000;
export const RAW_STALE_MS = 150_000;
export const RAW_CACHE_CONTROL = 'public, max-age=0, s-maxage=30, stale-while-revalidate=120';
export const RAW_MAX_BYTES = 4_000_000;
const FETCHED_AT = 'x-desk-fetched-at';

type Entry = { body: string; etag: string; fetchedAt: number };

let memory: Entry | null = null;
let inflight: Promise<Entry> | null = null;

export function resetRawCache(): void {
  memory = null;
  inflight = null;
}

type Ctx = { waitUntil(promise: Promise<unknown>): void } | undefined;

function edge(): Cache | null {
  try {
    if (typeof caches === 'undefined') return null;
    return (caches as CacheStorage & { default?: Cache }).default ?? null;
  } catch {
    return null;
  }
}

export async function etagOf(body: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const hex = [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'W/"' + hex + '"';
}

/** If-None-Match can carry a list and weak/strong forms. */
export function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  const bare = (v: string) => v.trim().replace(/^W\//, '');
  return header.split(',').some((v) => v.trim() === '*' || bare(v) === bare(etag));
}

function keyFor(request: Request): Request {
  const url = new URL(request.url);
  return new Request(url.origin + RAW_PATH, { method: 'GET' });
}

async function fetchUpstream(env: DeskBindings): Promise<Entry> {
  if (!liveReaderReady(env)) throw new Error('desk_reader_unconfigured');
  const apiKey = env.DESK_READER_APIKEY?.trim() || '';
  const base = (env.DESK_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const response = await fetch(base + '/raw', {
    headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('desk_raw_' + response.status);
  }
  const body = await response.text();
  if (body.length > RAW_MAX_BYTES) throw new Error('desk_raw_too_large');
  const parsed = JSON.parse(body) as { schema?: unknown; tables?: unknown };
  if (parsed.schema !== 'desk.raw.v3' || !parsed.tables || typeof parsed.tables !== 'object') {
    throw new Error('desk_raw_bad_schema');
  }
  return { body, etag: await etagOf(body), fetchedAt: Date.now() };
}

function refresh(env: DeskBindings): Promise<Entry> {
  inflight ??= fetchUpstream(env).then(
    (entry) => {
      memory = entry;
      inflight = null;
      return entry;
    },
    (error: unknown) => {
      inflight = null;
      throw error;
    },
  );
  return inflight;
}

async function store(request: Request, entry: Entry): Promise<void> {
  const cache = edge();
  if (!cache) return;
  await cache.put(keyFor(request), new Response(entry.body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=' + Math.round(RAW_STALE_MS / 1000),
      ETag: entry.etag,
      [FETCHED_AT]: String(entry.fetchedAt),
    },
  }));
}

async function cached(request: Request): Promise<Entry | null> {
  const cache = edge();
  let best = memory;
  if (cache) {
    try {
      const hit = await cache.match(keyFor(request));
      if (hit) {
        const fetchedAt = Number(hit.headers.get(FETCHED_AT));
        const etag = hit.headers.get('ETag');
        if (Number.isFinite(fetchedAt) && etag && (!best || fetchedAt > best.fetchedAt)) {
          best = { body: await hit.text(), etag, fetchedAt };
        }
      }
    } catch {
      // a cache miss is not an error
    }
  }
  return best;
}

function respond(request: Request, entry: Entry, state: 'fresh' | 'stale-revalidate' | 'miss' | 'stale-error', now: number): Response {
  const headers: Record<string, string> = {
    ...DESK_API_HEADERS,
    'Cache-Control': state === 'stale-error' ? 'no-store' : RAW_CACHE_CONTROL,
    ETag: entry.etag,
    Age: String(Math.max(0, Math.round((now - entry.fetchedAt) / 1000))),
    'X-Desk-Cache': state,
    'X-Desk-Schema': 'desk.raw.v3',
    Vary: 'Accept-Encoding',
  };
  if (state === 'stale-error') headers['X-Desk-Stale'] = '1';
  if (etagMatches(request.headers.get('If-None-Match'), entry.etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : entry.body, { status: 200, headers });
}

export async function handleDeskRaw(request: Request, env: DeskBindings, ctx?: Ctx, now = Date.now()): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...DESK_API_HEADERS, Allow: 'GET, HEAD' } });
  }
  const hit = await cached(request);
  const age = hit ? now - hit.fetchedAt : Infinity;
  if (hit && age < RAW_FRESH_MS) return respond(request, hit, 'fresh', now);
  if (hit && age < RAW_STALE_MS) {
    const work = refresh(env).then((entry) => store(request, entry)).catch((error: unknown) => {
      console.error(JSON.stringify({ event: 'desk_raw_revalidate_failed', error: error instanceof Error ? error.message : 'unknown' }));
    });
    if (ctx) ctx.waitUntil(work);
    return respond(request, hit, 'stale-revalidate', now);
  }
  try {
    const entry = await refresh(env);
    const put = store(request, entry).catch(() => undefined);
    if (ctx) ctx.waitUntil(put);
    return respond(request, entry, 'miss', now);
  } catch (error) {
    console.error(JSON.stringify({ event: 'desk_raw_failed', error: error instanceof Error ? error.message : 'unknown' }));
    if (hit) return respond(request, hit, 'stale-error', now);
    return new Response(JSON.stringify({ error: 'Desk ledger unavailable' }), { status: 503, headers: { ...DESK_API_HEADERS, 'Cache-Control': 'no-store' } });
  }
}
