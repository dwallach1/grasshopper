import { NextResponse } from 'next/server';
import { z } from 'zod';

import { isOperatorSession, operatorOrError } from '../../../../lib/operator-session';
import { isPostgresUndefinedRelation, openSql } from '../../../../lib/postgres';
import { PUSH_SCOPES, subscriptionBody } from '../../../../lib/sense/push';

const BodySchema = z.object({
  endpoint: z.string(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
  scopes: z.array(z.enum(PUSH_SCOPES)).min(1),
});

const DeleteSchema = z.object({
  endpoint: z.string(),
});

export async function POST(request: Request) {
  const gate = await operatorOrError();
  if (!isOperatorSession(gate)) return gate;
  const parsed = await readSubscription(request);
  if (!parsed) return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 });
  const body = subscriptionBody(parsed.endpoint, parsed.keys.p256dh, parsed.keys.auth, parsed.scopes);
  if (!body) return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 });
  const sql = openSql();
  try {
    const rows = await sql<{ stored: { endpoint: string; scopes: string[]; created_at: string } }[]>`
      select public.upsert_push_subscription(${sql.json(body)}) as stored
    `;
    const stored = rows[0]?.stored;
    if (!stored) return NextResponse.json({ error: 'Subscription was not stored' }, { status: 503 });
    return NextResponse.json({
      endpoint: stored.endpoint,
      scopes: stored.scopes,
      created_at: stored.created_at,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'unknown');
  } finally {
    await sql.end({ timeout: 1 });
  }
}

export async function DELETE(request: Request) {
  const gate = await operatorOrError();
  if (!isOperatorSession(gate)) return gate;
  const parsed = await readDelete(request);
  if (!parsed || !parsed.endpoint.startsWith('https://')) {
    return NextResponse.json({ error: 'Invalid endpoint' }, { status: 400 });
  }
  const sql = openSql();
  try {
    const rows = await sql<{ stored: { endpoint: string; deleted: boolean } }[]>`
      select public.delete_push_subscription(${parsed.endpoint}) as stored
    `;
    const stored = rows[0]?.stored;
    if (!stored) return NextResponse.json({ error: 'Subscription was not stored' }, { status: 503 });
    return NextResponse.json(stored);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'unknown');
  } finally {
    await sql.end({ timeout: 1 });
  }
}

async function readSubscription(request: Request) {
  try {
    const parsed = BodySchema.safeParse(await request.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function readDelete(request: Request) {
  try {
    const parsed = DeleteSchema.safeParse(await request.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function fail(message: string): NextResponse {
  if (isPostgresUndefinedRelation(message) || message.includes('push_subscription')) {
    return NextResponse.json({ error: 'Push subscriptions are not stored', missing_reason: 'not_stored' }, { status: 503 });
  }
  console.error(JSON.stringify({ event: 'push_subscription_failed', error: message }));
  return NextResponse.json({ error: 'Push subscription failed' }, { status: 503 });
}
