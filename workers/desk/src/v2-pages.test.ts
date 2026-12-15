import { beforeEach, describe, expect, test } from 'bun:test';

import { isV2PagePath, resetV2PagesCache, serveV2Page } from './v2-pages';

function assets(files: Record<string, string>) {
  const seen: string[] = [];
  return {
    seen,
    async fetch(input: Request | string): Promise<Response> {
      const url = new URL(typeof input === 'string' ? input : input.url);
      seen.push(url.pathname);
      const body = files[url.pathname];
      // the real binding's SPA fallback: a missing path gets the v1 home
      return new Response(body ?? 'v1-home', { status: 200, headers: { 'content-type': 'text/html' } });
    },
  };
}

const PAGES = JSON.stringify({ lot: ['AAPL', 'MCO'], letter: ['2026-12-14'] });

describe('v2 page routing', () => {
  beforeEach(() => resetV2PagesCache());

  test('matches only v2 page paths', () => {
    expect(isV2PagePath('/lot/MCO')).toBe(true);
    expect(isV2PagePath('/letter/2026-12-14')).toBe(true);
    expect(isV2PagePath('/v2-base/tide.json')).toBe(true);
    expect(isV2PagePath('/lot')).toBe(false);
    expect(isV2PagePath('/')).toBe(false);
    expect(isV2PagePath('/tide')).toBe(false);
  });

  test('a prebuilt symbol gets its own page', async () => {
    const a = assets({ '/v2-pages.json': PAGES, '/lot/MCO': 'mco-page', '/lot': 'lot-shell' });
    const res = await serveV2Page(new Request('https://desk.test/lot/MCO'), a);
    expect(await res.text()).toBe('mco-page');
  });

  test('a newer symbol or date gets the client shell, never the v1 home', async () => {
    const a = assets({ '/v2-pages.json': PAGES, '/lot': 'lot-shell', '/letter': 'letter-shell' });
    expect(await (await serveV2Page(new Request('https://desk.test/lot/NVDA'), a)).text()).toBe('lot-shell');
    expect(await (await serveV2Page(new Request('https://desk.test/letter/2026-12-15'), a)).text()).toBe('letter-shell');
  });

  test('the fixture overlays are not public', async () => {
    const a = assets({ '/v2-base/tide.json': '{}' });
    const res = await serveV2Page(new Request('https://desk.test/v2-base/tide.json'), a);
    expect(res.status).toBe(404);
    expect(a.seen).toEqual([]);
  });
});
