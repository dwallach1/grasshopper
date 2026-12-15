import { isPublicSnapshot, publicDeskJsonError, toPublicDeskSnapshot } from '@quantanamo/contracts/desk-snapshot';
import { NextResponse } from 'next/server';

import { isPublicDesk } from '../../../../lib/desk-mode';
import { homeProjection } from '../../../../lib/desk-v2/home';
import { loadDeskFromPostgres } from '../../../../lib/ledger';
import { hasDatabaseUrl } from '../../../../lib/postgres';
import { withMeasuredTests } from '../../../../lib/strategy-tests-public';
import { loadRootEnvLocal } from '../../../../load-root-env';

export const dynamic = 'force-dynamic';

function readSince(url: string): string | null {
  let since: string | null = null;
  try {
    since = new URL(url).searchParams.get('since');
  } catch {
    return null;
  }
  if (since === null || since === '') return null;
  const ms = Date.parse(since);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function project(text: string, since: string | null): NextResponse {
  const projected = homeProjection(text, new Date().toISOString(), since);
  if (!projected.ok) {
    return NextResponse.json(publicDeskJsonError(), { status: 503 });
  }
  return NextResponse.json(projected.model, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

/**
 * Slim read of the same desk bundle /api/desk already publishes.
 * No new query writes. Missing feeds stay null in the model.
 */
export async function GET(request: Request) {
  loadRootEnvLocal();
  if (!isPublicDesk()) {
    return NextResponse.json(publicDeskJsonError('Not found'), { status: 404 });
  }
  const since = readSince(request.url);
  const upstream = (process.env.DESK_UPSTREAM_URL || '').trim();
  if (!hasDatabaseUrl()) {
    if (!upstream) return NextResponse.json(publicDeskJsonError(), { status: 503 });
    try {
      const res = await fetch(`${upstream.replace(/\/$/, '')}/api/desk`, { cache: 'no-store' });
      const body = await res.text();
      if (!res.ok) {
        return new NextResponse(body, {
          status: res.status,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      return project(body, since);
    } catch (error) {
      console.error(JSON.stringify({
        event: 'desk_home_upstream_read_failed',
        error: error instanceof Error ? error.message : 'unknown',
      }));
      return NextResponse.json(publicDeskJsonError(), { status: 503 });
    }
  }
  try {
    const live = await loadDeskFromPostgres();
    const published = toPublicDeskSnapshot({
      ...live,
      tests: withMeasuredTests(live.tests, live.backtest_artifacts, live.cycles),
      source: 'postgres',
    });
    if (!isPublicSnapshot(published)) {
      return NextResponse.json(publicDeskJsonError(), { status: 503 });
    }
    return project(JSON.stringify(published), since);
  } catch (error) {
    console.error(JSON.stringify({
      event: 'desk_home_read_failed',
      error: error instanceof Error ? error.message : 'unknown',
    }));
    return NextResponse.json(publicDeskJsonError(), { status: 503 });
  }
}

export async function POST() {
  return NextResponse.json(publicDeskJsonError('Method not allowed'), { status: 405 });
}

export async function PUT() {
  return NextResponse.json(publicDeskJsonError('Method not allowed'), { status: 405 });
}

export async function PATCH() {
  return NextResponse.json(publicDeskJsonError('Method not allowed'), { status: 405 });
}

export async function DELETE() {
  return NextResponse.json(publicDeskJsonError('Method not allowed'), { status: 405 });
}
