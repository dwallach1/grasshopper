/**
 * Sends Declarative Web Push to stored endpoints.
 * The private VAPID key stays in the server environment. It is never logged.
 */

import { sendNotification } from 'web-push';

import { declarativePush, type PushScope } from './sense/push';
import { isPostgresUndefinedRelation, openSql, type Sql } from './postgres';

export type PushEndpoint = {
  endpoint: string;
  p256dh: string;
  auth: string;
  scopes: readonly string[];
};

export type PushNotice = {
  scope: PushScope;
  title: string;
  body: string;
  navigate: string;
  badge: number | null;
};

export type PushDispatch = {
  sent: number;
  failed: number;
  skipped: number;
  missing: string | null;
};

type Vapid = {
  subject: string;
  publicKey: string;
  privateKey: string;
};

export function endpointsForScope(rows: readonly PushEndpoint[], scope: string): PushEndpoint[] {
  return rows.filter((row) => row.scopes.includes(scope) && row.endpoint.startsWith('https://'));
}

export function readVapid(): Vapid | null {
  const subject = process.env.VAPID_SUBJECT?.trim() ?? '';
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) return null;
  if (publicKey === '' || privateKey === '') return null;
  return { subject, publicKey, privateKey };
}

export async function dispatchPush(notice: PushNotice, sql: Sql | null = null): Promise<PushDispatch> {
  const payload = declarativePush(notice.title, notice.body, notice.navigate, notice.badge);
  if (!payload) return { sent: 0, failed: 0, skipped: 0, missing: 'notice_refused' };
  const vapid = readVapid();
  if (!vapid) return { sent: 0, failed: 0, skipped: 0, missing: 'vapid_not_stored' };
  const encoded = JSON.stringify(payload);
  if (Buffer.byteLength(encoded) > 4096) return { sent: 0, failed: 0, skipped: 0, missing: 'payload_too_large' };
  const db = sql ?? openSql();
  const close = sql === null;
  try {
    const rows = await db<{ endpoint: string; p256dh: string; auth: string; scopes: string[] }[]>`
      select endpoint,
             keys->>'p256dh' as p256dh,
             keys->>'auth' as auth,
             scopes
      from public.push_subscriptions
    `;
    const targets = endpointsForScope(rows.map((row) => ({
      endpoint: row.endpoint,
      p256dh: row.p256dh,
      auth: row.auth,
      scopes: row.scopes,
    })), notice.scope);
    let sent = 0;
    let failed = 0;
    for (const target of targets) {
      try {
        await sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          encoded,
          { vapidDetails: vapid, TTL: 60 },
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        console.error(JSON.stringify({
          event: 'push_send_failed',
          scope: notice.scope,
          error: error instanceof Error ? error.message : 'unknown',
        }));
      }
    }
    return { sent, failed, skipped: rows.length - targets.length, missing: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown';
    if (isPostgresUndefinedRelation(message) || message.includes('push_subscriptions')) {
      return { sent: 0, failed: 0, skipped: 0, missing: 'not_stored' };
    }
    console.error(JSON.stringify({ event: 'push_dispatch_failed', scope: notice.scope, error: message }));
    return { sent: 0, failed: 0, skipped: 0, missing: 'read_failed' };
  } finally {
    if (close) await db.end({ timeout: 1 });
  }
}
