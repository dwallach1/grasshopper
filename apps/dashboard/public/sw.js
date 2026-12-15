/* Orrery shell. Cache-first for assets, stale-while-revalidate for the desk bundle.
 * Offline navigations serve the last cached page plus a dated banner.
 * Keep the banner sentences aligned with offlineSkyBanner in lib/sense/offline.ts.
 * No audio files. No invented timestamps.
 */
const SHELL_CACHE = 'orrery-shell-v1';
const BUNDLE_CACHE = 'orrery-bundle-v1';
const ASSET_CACHE = 'orrery-asset-v1';
const KEEP = [SHELL_CACHE, BUNDLE_CACHE, ASSET_CACHE];
const PRECACHE = [
  '/manifest.webmanifest',
  '/orrery/icon-192.png',
  '/orrery/icon-512.png',
  '/orrery/icon-maskable-512.png',
  '/orrery/apple-touch-icon.png',
  '/orrery/icon.svg',
];

function kindOf(value) {
  return Object.prototype.toString.call(value);
}

function isString(value) {
  return kindOf(value) === '[object String]';
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function formatPacific(iso) {
  if (!isString(iso)) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  let hour = '';
  let minute = '';
  let period = '';
  for (const part of parts) {
    if (part.type === 'hour') hour = part.value;
    if (part.type === 'minute') minute = part.value;
    if (part.type === 'dayPeriod') period = part.value;
  }
  if (!hour || !minute || !period) return null;
  return `${hour}:${minute}${period.replace(/[.\s]/g, '').toLowerCase()} PT`;
}

function observedAtOf(body) {
  if (kindOf(body) !== '[object Object]') return null;
  const book = body.book;
  if (kindOf(book) === '[object Object]' && formatPacific(book.observed_at)) return book.observed_at;
  if (formatPacific(body.generated_at)) return body.generated_at;
  return null;
}

function offlineBanner(observedAt, hasCache) {
  const formatted = formatPacific(observedAt);
  if (formatted) return `Offline · sky as of ${formatted}`;
  if (hasCache) return 'Offline · sky time not stored';
  return 'Offline · no sky stored';
}

function escapeText(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function bannerTag(text) {
  return (
    '<div id="orrery-offline" role="status" style="position:sticky;top:0;z-index:40;padding:10px 14px;background:#0B0E16;color:#E8ECF4;font:14px/1.4 sans-serif">' +
    escapeText(text) +
    '</div>'
  );
}

function offlineDocument(text) {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Orrery</title><link rel="manifest" href="/manifest.webmanifest"></head>' +
    '<body style="margin:0;background:#05060A;color:#E8ECF4">' +
    bannerTag(text) +
    '</body></html>'
  );
}

function injectBanner(html, text) {
  if (html.includes('id="orrery-offline"')) return html;
  const match = html.match(/<body[^>]*>/i);
  if (!match) return offlineDocument(text);
  return html.replace(match[0], match[0] + bannerTag(text));
}

function isBundle(url) {
  return url.origin === self.location.origin && (url.pathname === '/api/desk' || url.pathname === '/api/ledger');
}

function isAsset(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname === '/sw.js') return false;
  return url.pathname.startsWith('/_next/static/') || /\.(?:png|svg|css|js|woff2?|webmanifest)$/.test(url.pathname);
}

async function latestSky() {
  const cache = await caches.open(BUNDLE_CACHE);
  const keys = await cache.keys();
  let observedAt = null;
  let observedMs = Number.NEGATIVE_INFINITY;
  for (const request of keys) {
    const response = await cache.match(request);
    if (!response) continue;
    const at = observedAtOf(parseJson(await response.clone().text()));
    if (!at) continue;
    const ms = Date.parse(at);
    if (ms > observedMs) {
      observedMs = ms;
      observedAt = at;
    }
  }
  const shell = await caches.open(SHELL_CACHE);
  const shellKeys = await shell.keys();
  return { observedAt, hasCache: keys.length > 0 || shellKeys.length > 0 };
}

function tellClients(payload) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) client.postMessage(payload);
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        PRECACHE.map(async (path) => {
          try {
            const response = await fetch(path);
            if (response.ok) await cache.put(path, response);
          } catch {
            /* A missing icon must not block the worker. */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith('orrery-') && !KEEP.includes(name)).map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (isBundle(url)) {
    event.respondWith(bundleResponse(event, request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request));
    return;
  }
  if (isAsset(url)) {
    event.respondWith(assetResponse(request));
  }
});

async function bundleResponse(event, request) {
  const cache = await caches.open(BUNDLE_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response && response.ok) void cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  const fresh = await refresh;
  if (fresh) return fresh;
  const sky = await latestSky();
  event.waitUntil(tellClients({ type: 'orrery-offline', observedAt: sky.observedAt, hasCache: sky.hasCache }));
  return new Response(JSON.stringify({ error: 'no sky stored' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function navigationResponse(request) {
  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      const cache = await caches.open(SHELL_CACHE);
      void cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const cached = (await cache.match(request)) || (await cache.match('/'));
    const sky = await latestSky();
    const hasCache = sky.hasCache || Boolean(cached);
    const text = offlineBanner(sky.observedAt, hasCache);
    void tellClients({ type: 'orrery-offline', observedAt: sky.observedAt, hasCache });
    if (!cached) {
      return new Response(offlineDocument(text), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    const html = await cached.text();
    return new Response(injectBanner(html, text), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}

async function assetResponse(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh.ok) void cache.put(request, fresh.clone());
  return fresh;
}

function declarativePayload(text) {
  const body = parseJson(text);
  if (kindOf(body) !== '[object Object]' || body.web_push !== 8030) return null;
  const notification = body.notification;
  if (kindOf(notification) !== '[object Object]') return null;
  if (!isString(notification.title) || notification.title.trim() === '') return null;
  if (!isString(notification.navigate) || !notification.navigate.startsWith('https://')) return null;
  return notification;
}

self.addEventListener('push', (event) => {
  const text = event.data ? event.data.text() : '';
  const notification = declarativePayload(text);
  if (!notification) return;
  const tasks = [
    self.registration.showNotification(notification.title, {
      body: isString(notification.body) ? notification.body : '',
      lang: 'en-US',
      dir: 'ltr',
      data: { navigate: notification.navigate },
    }),
  ];
  if (isString(notification.app_badge) && self.navigator && self.navigator.setAppBadge) {
    const count = Number(notification.app_badge);
    if (Number.isInteger(count) && count > 0) tasks.push(self.navigator.setAppBadge(count));
    if (count === 0 && self.navigator.clearAppBadge) tasks.push(self.navigator.clearAppBadge());
  }
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  if (kindOf(data) !== '[object Object]' || !isString(data.navigate)) return;
  event.waitUntil(self.clients.openWindow(data.navigate));
});
