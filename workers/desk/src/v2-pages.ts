/**
 * WATERLINE v2 page routing. The static export prebuilds /lot/<symbol> and
 * /letter/<date> only for the symbols and dates in its snapshot; the export
 * script lists them in /v2-pages.json. A symbol or date newer than the build
 * gets the /lot or /letter client shell, which reads the segment from the path
 * and loads it live from /api/desk/v2. Without this, the SPA fallback would
 * hand those paths the v1 home.
 *
 * /v2-base/*.json are the projection's fixture overlays, read through the
 * ASSETS binding by desk-api.ts. They are not public pages, so a browser gets 404.
 */

import { asRecord, parseJson, type Json } from '../../../apps/dashboard/lib/desk-v2/live/merge';

type Assets = { fetch(input: Request | string): Promise<Response> };

type V2Pages = { readonly lot: ReadonlySet<string>; readonly letter: ReadonlySet<string> };

let pagesCache: Promise<V2Pages | null> | null = null;

const PAGE = /^\/(lot|letter)\/([^/]+)\/?$/;

export function isV2PagePath(path: string): boolean {
  return path.startsWith('/v2-base/') || PAGE.test(path);
}

function listOf(value: Json | undefined): ReadonlySet<string> {
  return new Set(Array.isArray(value) ? value.filter((item): item is string => item === String(item)) : []);
}

async function loadPages(assets: Assets, origin: string): Promise<V2Pages | null> {
  try {
    const response = await assets.fetch(new Request(origin + '/v2-pages.json'));
    if (!response.ok) return null;
    const record = asRecord(parseJson(await response.text()) ?? undefined);
    return record === null ? null : { lot: listOf(record.lot), letter: listOf(record.letter) };
  } catch {
    return null;
  }
}

export function resetV2PagesCache(): void {
  pagesCache = null;
}

export async function serveV2Page(request: Request, assets: Assets): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/v2-base/')) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const match = PAGE.exec(url.pathname);
  if (match === null) return assets.fetch(request);
  const kind = match[1] === 'lot' ? 'lot' : 'letter';
  let segment: string;
  try {
    segment = decodeURIComponent(match[2] ?? '');
  } catch {
    segment = '';
  }
  pagesCache ??= loadPages(assets, url.origin);
  const pages = await pagesCache;
  if (pages === null) pagesCache = null;
  if (pages !== null && pages[kind].has(segment)) return assets.fetch(request);
  // the shell at /lot or /letter, same URL in the address bar
  const shell = await assets.fetch(new Request(url.origin + '/' + kind + url.search, { headers: request.headers }));
  return new Response(shell.body, { status: shell.status, headers: shell.headers });
}
