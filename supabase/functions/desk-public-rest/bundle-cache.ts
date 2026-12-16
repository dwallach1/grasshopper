/**
 * Bundle response helpers for the legacy /bundle endpoints.
 *
 * desk_public_bundle (the Postgres-cached UI blob) is retired: nothing here
 * reads or writes it. /bundle is computed on read and cached only at the
 * Cloudflare edge by the desk Worker. New clients use /raw (raw.ts).
 */

export const BUNDLE_FRESH_MS = 45_000;
/** /api/health only. Kept for header compatibility; there is no rebuild to wait on. */
export const HEALTH_REFRESH_WAIT_MS = 3_000;
/** Set by the desk Worker on /api/health. Absent on /api/desk. */
export const DESK_HEALTH_WAIT_HEADER = 'x-desk-health-wait';
export const DESK_BUNDLE_REFRESHING_HEADER = 'x-desk-bundle-refreshing';
export const LEDGER_SNAPSHOT_AT_HEADER = 'x-ledger-snapshot-at';
export const LEDGER_MARK_AT_HEADER = 'x-ledger-mark-at';

export type BundleSlot = 'public' | 'full';

function denoEnv(name: string): string {
  const deno = (globalThis as {
    Deno?: { env?: { get?: (key: string) => string | undefined } };
  }).Deno;
  return deno?.env?.get?.(name)?.trim() || '';
}

function supabaseBase(): string {
  return denoEnv('SUPABASE_URL').replace(/\/$/, '');
}

function authHeaders(prefer?: string): Headers {
  const headers = new Headers();
  const serviceKey = denoEnv('SUPABASE_SERVICE_ROLE_KEY');
  headers.set('apikey', serviceKey);
  headers.set('Authorization', `Bearer ${serviceKey}`);
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');
  if (prefer) headers.set('Prefer', prefer);
  return headers;
}

function logEvent(event: string, fields: Record<string, unknown>): void {
  console.error(JSON.stringify({ event, ...fields }));
}
/** A stored book has the core arrays the assembler reads. `{}` is a lock, not a book. */
export function usableBundlePayload(payload: unknown): payload is Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const row = payload as Record<string, unknown>;
  return Array.isArray(row.positions) && Array.isArray(row.theses);
}

export function bundleIsFresh(generatedAt: string, now = Date.now()): boolean {
  const parsed = Date.parse(generatedAt);
  if (!Number.isFinite(parsed)) return false;
  const age = now - parsed;
  return age < BUNDLE_FRESH_MS && age > -5 * 60_000;
}

export type LedgerFreshness = {
  snapshotAt: string | null;
  markAt: string | null;
};

export function bundleResponse(
  payload: Record<string, unknown>,
  stale: boolean,
  meta?: { refreshing?: boolean; ledger?: LedgerFreshness | null },
): Response {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (stale) headers['X-Desk-Stale'] = '1';
  if (meta?.refreshing) headers[DESK_BUNDLE_REFRESHING_HEADER] = '1';
  if (meta?.ledger?.snapshotAt) headers[LEDGER_SNAPSHOT_AT_HEADER] = meta.ledger.snapshotAt;
  if (meta?.ledger?.markAt) headers[LEDGER_MARK_AT_HEADER] = meta.ledger.markAt;
  return Response.json(payload, { headers });
}

function isoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return value;
}

/**
 * Latest account snapshot and equity mark. One indexed read, not the bundle fan-out.
 * A missing function (migration not applied yet) is a miss: the book still serves.
 */
export async function readLedgerFreshness(): Promise<LedgerFreshness | null> {
  try {
    const base = supabaseBase();
    if (!base || !denoEnv('SUPABASE_SERVICE_ROLE_KEY')) return null;
    const response = await fetch(`${base}/rest/v1/rpc/desk_public_ledger_freshness`, {
      method: 'POST',
      headers: authHeaders(),
      body: '{}',
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const row = body as Record<string, unknown>;
    return {
      snapshotAt: isoTimestamp(row.snapshot_at),
      markAt: isoTimestamp(row.mark_at),
    };
  } catch (error) {
    logEvent('desk_public_ledger_freshness_failed', {
      error: error instanceof Error ? error.message : 'unknown',
    });
    return null;
  }
}

