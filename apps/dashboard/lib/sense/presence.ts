/**
 * Browser wiring for the service worker, the audio desk, and push opt-in.
 * Push permission and the audio unlock both have to run from a tap.
 * The subscription is posted to PUSH_SUBSCRIPTION_PATH. This file does not
 * write a ledger row and does not embed a private key.
 */

import { z } from 'zod';

import { installedDisplay } from './badge';
import { browserSenseHost, SenseDesk } from './engine';
import {
  offlineSkyBanner,
  readCachedSky,
  type CachedSky,
} from './offline';
import { memoryStore, type KeyValueStore } from './preferences';
import {
  bodyFromSubscriptionJson,
  decodeVapidPublicKey,
  sendPushSubscription,
  sendPushUnsubscribe,
  type PushPostResult,
  type PushScope,
} from './push';

const OfflineMessageSchema = z.object({
  type: z.literal('orrery-offline'),
  observedAt: z.string().nullable(),
  hasCache: z.boolean(),
});

let desk: SenseDesk | null = null;

export function senseDesk(): SenseDesk | null {
  return desk;
}

export function bootSense(store: KeyValueStore, reducedMotion: boolean): SenseDesk {
  if (desk === null) desk = new SenseDesk(store, reducedMotion, browserSenseHost());
  else desk.setReducedMotion(reducedMotion);
  return desk;
}

export function registerServiceWorker(container: ServiceWorkerContainer | null): void {
  if (container === null) return;
  void container.register('/sw.js', { scope: '/' }).catch(() => {
    // An insecure origin or a rejected worker leaves the online desk working.
  });
}

export function readInstalled(nav: Navigator, standaloneMedia: boolean): boolean {
  let iosStandalone = false;
  if ('standalone' in nav) {
    // SAFETY: iOS home-screen web apps set navigator.standalone. The DOM lib omits it.
    iosStandalone = (nav as Navigator & { standalone?: boolean }).standalone === true;
  }
  return installedDisplay(standaloneMedia, iosStandalone);
}

function resolvePushManager(registration: ServiceWorkerRegistration | null): PushManager | null {
  if (registration) return registration.pushManager;
  if (!('pushManager' in window)) return null;
  // SAFETY: Declarative Web Push adds window.pushManager. The DOM lib omits it.
  const manager = (window as Window & { pushManager?: PushManager }).pushManager;
  return manager ?? null;
}

/**
 * Call from a tap. Asks for notification permission, subscribes with the
 * VAPID public key, and posts the endpoint. Null when permission is denied,
 * the key is not a P-256 point, or the browser has no push manager.
 */
export async function enablePushFromGesture(
  vapidPublicKey: string,
  scopes: readonly PushScope[],
  registration: ServiceWorkerRegistration | null,
): Promise<PushPostResult | null> {
  if (!('Notification' in window)) return null;
  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch {
    return null;
  }
  if (permission !== 'granted') return null;
  const bytes = decodeVapidPublicKey(vapidPublicKey);
  if (bytes === null) return null;
  const key = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(key).set(bytes);
  const manager = resolvePushManager(registration);
  if (manager === null) return null;
  let subscription: PushSubscription;
  try {
    subscription = await manager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  } catch {
    return null;
  }
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh ?? '';
  const auth = json.keys?.auth ?? '';
  const body = bodyFromSubscriptionJson(
    {
      endpoint: json.endpoint ?? null,
      keys: p256dh === '' || auth === '' ? null : { p256dh, auth },
    },
    scopes,
  );
  if (body === null) return null;
  return sendPushSubscription(body);
}

export async function disablePush(endpoint: string): Promise<PushPostResult> {
  return sendPushUnsubscribe(endpoint);
}

export function paintOfflineBanner(text: string | null): void {
  const existing = document.getElementById('orrery-offline');
  if (text === null) {
    existing?.remove();
    return;
  }
  const node = existing ?? document.createElement('div');
  node.id = 'orrery-offline';
  node.setAttribute('role', 'status');
  node.textContent = text;
  node.style.position = 'sticky';
  node.style.top = '0';
  node.style.zIndex = '40';
  node.style.padding = '10px 14px';
  node.style.background = '#0B0E16';
  node.style.color = '#E8ECF4';
  node.style.font = '14px/1.4 sans-serif';
  if (!existing) document.body.prepend(node);
}

export async function refreshOfflineBanner(online: boolean, storage: CacheStorage | null): Promise<CachedSky> {
  if (online) {
    paintOfflineBanner(null);
    return { observedAt: null, hasCache: false };
  }
  const sky = await readCachedSky(storage);
  paintOfflineBanner(offlineSkyBanner(false, sky.observedAt, sky.hasCache));
  return sky;
}

export function rememberStore(): KeyValueStore {
  try {
    window.localStorage.getItem('orrery.sense');
    return window.localStorage;
  } catch {
    // Private mode can throw. The choice then lasts for this page only.
    return memoryStore();
  }
}

export function parseOfflineEvent(event: MessageEvent): { observedAt: string | null; hasCache: boolean } | null {
  const parsed = OfflineMessageSchema.safeParse(event.data);
  if (!parsed.success) return null;
  return { observedAt: parsed.data.observedAt, hasCache: parsed.data.hasCache };
}
