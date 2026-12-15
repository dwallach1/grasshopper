/**
 * Push subscription client.
 * The phone builds the body and posts it. It does not hold a service-role key
 * and it does not write the ledger itself. The server contract is in README.md.
 * VAPID private keys never appear here.
 */

import { z } from 'zod';

export const PUSH_SUBSCRIPTION_PATH = '/api/push/subscriptions';
export const PUSH_SCOPES = ['fills', 'breaches', 'nightfall'] as const;
export type PushScope = (typeof PUSH_SCOPES)[number];

export type PushSubscriptionKeys = {
  p256dh: string;
  auth: string;
};

export type PushSubscriptionBody = {
  endpoint: string;
  keys: PushSubscriptionKeys;
  scopes: PushScope[];
};

export type PushPostResult = {
  ok: boolean;
  status: number;
};

export type PushStored = {
  endpoint: string;
  scopes: PushScope[];
  created_at: string;
};

const PushStoredSchema = z.object({
  endpoint: z.string().min(1),
  scopes: z.array(z.enum(PUSH_SCOPES)).min(1),
  created_at: z.string().min(1),
});

const ScopeSchema = z.enum(PUSH_SCOPES);

export function subscriptionBody(
  endpoint: string,
  p256dh: string,
  auth: string,
  scopes: readonly PushScope[],
): PushSubscriptionBody | null {
  const trimmed = endpoint.trim();
  if (!trimmed.startsWith('https://') || trimmed.length > 4096) return null;
  if (p256dh.trim() === '' || auth.trim() === '') return null;
  if (p256dh.length > 256 || auth.length > 256) return null;
  if (scopes.length === 0) return null;
  const unique: PushScope[] = [];
  for (const scope of scopes) {
    const parsed = ScopeSchema.safeParse(scope);
    if (!parsed.success) return null;
    if (!unique.includes(parsed.data)) unique.push(parsed.data);
  }
  if (unique.length === 0) return null;
  return {
    endpoint: trimmed,
    keys: { p256dh, auth },
    scopes: unique,
  };
}

export type PushSubscriptionJson = {
  endpoint: string | null;
  keys: { p256dh: string; auth: string } | null;
};

export function bodyFromSubscriptionJson(
  json: PushSubscriptionJson,
  scopes: readonly PushScope[],
): PushSubscriptionBody | null {
  if (json.endpoint === null || json.keys === null) return null;
  return subscriptionBody(json.endpoint, json.keys.p256dh, json.keys.auth, scopes);
}

/** Uncompressed P-256 point: 65 bytes, leading 0x04. Null when the text is not that key. */
export function decodeVapidPublicKey(encoded: string): Uint8Array | null {
  const trimmed = encoded.trim();
  if (trimmed === '') return null;
  const padded = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  let binary: string;
  try {
    binary = atob(padded + pad);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  if (bytes.length !== 65 || bytes[0] !== 4) return null;
  return bytes;
}

export type DeclarativeNotification = {
  title: string;
  lang: 'en-US';
  dir: 'ltr';
  body: string;
  navigate: string;
  silent: false;
  app_badge?: string;
};

export type DeclarativePush = {
  web_push: 8030;
  notification: DeclarativeNotification;
};

/**
 * Declarative Web Push payload (WebKit: web_push 8030).
 * Title and navigate are required. Badge is omitted when the count is unknown,
 * including when the caller passes null. A negative or fractional count is refused.
 */
export function declarativePush(
  title: string,
  body: string,
  navigate: string,
  badge: number | null,
): DeclarativePush | null {
  const trimmedTitle = title.trim();
  const trimmedNavigate = navigate.trim();
  if (trimmedTitle === '' || !trimmedNavigate.startsWith('https://')) return null;
  const notification: DeclarativeNotification = {
    title: trimmedTitle,
    lang: 'en-US',
    dir: 'ltr',
    body,
    navigate: trimmedNavigate,
    silent: false,
  };
  if (badge !== null) {
    if (!Number.isInteger(badge) || badge < 0) return null;
    notification.app_badge = String(badge);
  }
  return { web_push: 8030, notification };
}

export function parsePushStored(text: string): PushStored | null {
  let parsed: ReturnType<typeof JSON.parse>;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const result = PushStoredSchema.safeParse(parsed);
  if (!result.success) return null;
  return {
    endpoint: result.data.endpoint,
    scopes: result.data.scopes,
    created_at: result.data.created_at,
  };
}

export async function sendPushSubscription(body: PushSubscriptionBody): Promise<PushPostResult> {
  try {
    const response = await fetch(PUSH_SUBSCRIPTION_PATH, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function sendPushUnsubscribe(endpoint: string): Promise<PushPostResult> {
  if (!endpoint.startsWith('https://')) return { ok: false, status: 0 };
  try {
    const response = await fetch(PUSH_SUBSCRIPTION_PATH, {
      method: 'DELETE',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
