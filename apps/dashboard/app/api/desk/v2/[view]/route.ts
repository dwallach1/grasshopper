import { isPublicSnapshot, publicDeskJsonError, toPublicDeskSnapshot } from '@quantanamo/contracts/desk-snapshot';
import { NextResponse } from 'next/server';

import { FIXTURE_BASES } from '../../../../../lib/desk-v2/live/bases';
import { projectV2 } from '../../../../../lib/desk-v2/live/project';
import { loadDeskFromPostgres } from '../../../../../lib/ledger';
import { hasDatabaseUrl } from '../../../../../lib/postgres';
import { withMeasuredTests } from '../../../../../lib/strategy-tests-public';
import { loadRootEnvLocal } from '../../../../../load-root-env';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ view: string }> };

/** The published desk JSON: the local ledger when this server has one, else DESK_UPSTREAM_URL's /api/desk. Read-only either way. */
async function publishedText(): Promise<string | null> {
  if (hasDatabaseUrl()) {
    const live = await loadDeskFromPostgres();
    const published = toPublicDeskSnapshot({
      ...live,
      tests: withMeasuredTests(live.tests, live.backtest_artifacts, live.cycles),
      source: 'postgres',
    });
    return isPublicSnapshot(published) ? JSON.stringify(published) : null;
  }
  const upstream = (process.env.DESK_UPSTREAM_URL || '').trim();
  if (!upstream) return null;
  const res = await fetch(upstream.replace(/\/$/, '') + '/api/desk', { cache: 'no-store' });
  return res.ok ? await res.text() : null;
}

/**
 * GET /api/desk/v2/{home|lot|letter|tide|mind}: the v2 page payloads over the
 * same published bundle /api/desk serves (lib/desk-v2/live). The public Worker
 * answers the same paths in production; this handler serves next dev/start.
 */
export async function GET(request: Request, { params }: Params) {
  loadRootEnvLocal();
  const { view } = await params;
  const url = new URL(request.url);
  try {
    const text = await publishedText();
    if (text === null) return NextResponse.json(publicDeskJsonError(), { status: 503 });
    const out = projectV2(view, text, {
      symbol: url.searchParams.get('symbol'),
      date: url.searchParams.get('date'),
      since: url.searchParams.get('since'),
    }, new Date().toISOString(), FIXTURE_BASES);
    return NextResponse.json(out.body, { status: out.status, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error(JSON.stringify({ event: 'desk_v2_read_failed', view, error: error instanceof Error ? error.message : 'unknown' }));
    return NextResponse.json(publicDeskJsonError(), { status: 503 });
  }
}

export async function POST() {
  return NextResponse.json(publicDeskJsonError('Method not allowed'), { status: 405 });
}
