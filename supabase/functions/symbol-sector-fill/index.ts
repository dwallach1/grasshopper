/**
 * Scheduled sector fill. pg_cron posts here with the project secret key on
 * apikey. verify_jwt is off because that call is not a user JWT. The handler
 * accepts only a project secret key, then fills symbol_sector_gaps.
 *
 * The cron gets a short ack. The fill keeps running. A body with "wait": true
 * holds the response until the fill finishes, for a dry run.
 * FINANCIAL_DATASETS_API_KEY is the function secret. It is never logged.
 */
import { fillSymbolSectors, type LedgerCaller } from './fill.ts';

const MAX_BODY = 8 * 1024;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function secretKeys(): string[] {
  const keys: string[] = [];
  for (const name of ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    const value = Deno.env.get(name);
    if (value && value.trim()) keys.push(value.trim());
  }
  const named = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (named) {
    try {
      const parsed = JSON.parse(named) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const value of Object.values(parsed)) {
          if (typeof value === 'string' && value.trim()) keys.push(value.trim());
        }
      }
    } catch {
      // A bad env value is not a key. The call stays refused.
    }
  }
  return keys;
}

function presentedKey(request: Request): string {
  const apikey = request.headers.get('apikey') || '';
  if (apikey.trim()) return apikey.trim();
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match?.[1]?.trim() || '';
}

function authorized(request: Request): boolean {
  const presented = presentedKey(request);
  if (!presented) return false;
  return secretKeys().some((key) => constantTimeEqual(presented, key));
}

function serviceKey(): string | null {
  const keys = secretKeys();
  return keys[0] || null;
}

function ledgerCaller(base: string, apiKey: string): LedgerCaller {
  return async (fn, args) => {
    const headers: Record<string, string> = {
      apikey: apiKey,
      'content-type': 'application/json',
    };
    if (!apiKey.startsWith('sb_secret_')) headers.authorization = `Bearer ${apiKey}`;
    const response = await fetch(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p: args }),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${fn} HTTP ${response.status}`);
    }
    return text ? JSON.parse(text) as unknown : null;
  };
}

function summary(report: {
  ok: boolean;
  wrote: number;
  no_sector: string[];
  retry: unknown[];
  skip?: string;
  unfetched?: string[];
  error?: string;
  degraded?: boolean;
  degraded_reason?: string;
}): Record<string, unknown> {
  return {
    event: 'symbol_sector_fill',
    ok: report.ok,
    wrote: report.wrote,
    no_sector: report.no_sector.length,
    retry: report.retry.length,
    ...(report.skip ? { skip: report.skip } : {}),
    ...(report.unfetched ? { unfetched: report.unfetched.length } : {}),
    ...(report.error ? { error: report.error } : {}),
    ...(report.degraded ? { degraded: true, degraded_reason: report.degraded_reason } : {}),
  };
}

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json(405, { ok: false, error: 'method' });
  if (!authorized(request)) return json(401, { ok: false, error: 'unauthorized' });

  const base = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const key = serviceKey();
  if (!base || !key) {
    console.error(JSON.stringify({ event: 'symbol_sector_fill_unavailable' }));
    return json(503, { ok: false, error: 'ledger unavailable' });
  }

  let wait = false;
  let limit: number | undefined;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json(413, { ok: false, error: 'body too large' });
    const body = raw ? JSON.parse(raw) as unknown : {};
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const record = body as Record<string, unknown>;
      wait = record.wait === true;
      if (typeof record.limit === 'number') limit = record.limit;
    }
  } catch {
    return json(400, { ok: false, error: 'body is not JSON' });
  }

  const apiKey = Deno.env.get('FINANCIAL_DATASETS_API_KEY')?.trim() || null;
  const run = () => fillSymbolSectors(ledgerCaller(base, key), apiKey, { limit });

  if (wait) {
    try {
      const report = await run();
      console.log(JSON.stringify(summary(report)));
      return json(200, report);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      console.error(JSON.stringify({ event: 'symbol_sector_fill_failed', error: message.slice(0, 300) }));
      return json(500, { ok: false, error: message.slice(0, 300) });
    }
  }

  const pending = run().then(
    (report) => {
      console.log(JSON.stringify(summary(report)));
    },
    (error: unknown) => {
      const message = error instanceof Error ? error.message : 'unknown';
      console.error(JSON.stringify({ event: 'symbol_sector_fill_failed', error: message.slice(0, 300) }));
    },
  );
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) {
    EdgeRuntime.waitUntil(pending);
  }
  return json(202, { ok: true, accepted: true });
});
