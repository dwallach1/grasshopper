import { describe, expect, test } from 'bun:test';

import { toPublicDeskSnapshot } from '@quantanamo/contracts/desk-snapshot';

import deskFixture from '../../../apps/dashboard/lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { handleDeskApi } from './desk-api';

import extras from '../../../apps/dashboard/components/v2/lot/__fixtures__/lot-extras-2026-12-14.json';
import mind from '../../../apps/dashboard/components/v2/mind/__fixtures__/mind-2026-12-14.json';
import tide from '../../../apps/dashboard/components/v2/tide/__fixtures__/tide-history-2026-12-14.json';

const files: Record<string, unknown> = { '/v2-base/tide.json': tide, '/v2-base/mind.json': mind, '/v2-base/extras.json': extras };
const ASSETS = {
  async fetch(req: Request): Promise<Response> {
    const body = files[new URL(req.url).pathname];
    return body === undefined ? new Response('nope', { status: 404 }) : new Response(JSON.stringify(body));
  },
};
const env = { DESK_SUPABASE_URL: 'https://example.invalid', DESK_READER_APIKEY: 'k', DESK_READER_JWT: 'j', ASSETS };
// SAFETY: the trimmed fixture is a published desk body; toPublicDeskSnapshot re-validates and stamps it.
const published = toPublicDeskSnapshot(deskFixture as unknown as Parameters<typeof toPublicDeskSnapshot>[0]);
const loader = async () => published;

describe('/api/desk/v2/*', () => {
  test('home projects the published bundle', async () => {
    const res = await handleDeskApi(new Request('https://desk.test/api/desk/v2/home?since=2026-12-14T12:00:00Z'), env, loader);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { origin: string; home: { figures: { nav: string }; since: { lastSeenAt: string } } };
    expect(body.origin).toBe('live');
    expect(body.home.figures.nav).toBe('$4,717.00');
    expect(body.home.since.lastSeenAt).toBe('2026-12-14T12:00:00.000Z');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  test('tide reads its stored base from assets', async () => {
    const res = await handleDeskApi(new Request('https://desk.test/api/desk/v2/tide'), env, loader);
    const body = (await res.json()) as { pack: { closesTotal: number; sessions: unknown[] } };
    expect(body.pack.closesTotal).toBe(35);
    expect(body.pack.sessions.length).toBe(77);
  });

  test('lot, letter, tide and mind answer; PLTR and unknown views 404; writes 405', async () => {
    for (const path of ['lot?symbol=MCO', 'letter?date=2026-12-14', 'tide', 'mind']) {
      const res = await handleDeskApi(new Request('https://desk.test/api/desk/v2/' + path), env, loader);
      expect(res.status).toBe(200);
      expect(await res.text()).not.toMatch(/PLTR|palantir/i);
    }
    expect((await handleDeskApi(new Request('https://desk.test/api/desk/v2/lot?symbol=PLTR'), env, loader)).status).toBe(404);
    expect((await handleDeskApi(new Request('https://desk.test/api/desk/v2/nope'), env, loader)).status).toBe(404);
    expect((await handleDeskApi(new Request('https://desk.test/api/desk/v2/home', { method: 'POST' }), env, loader)).status).toBe(405);
  });
});
