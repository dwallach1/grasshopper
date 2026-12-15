/**
 * Offline sky banner. The time is a stored observation, formatted in Pacific time.
 * A missing timestamp is said as missing.
 */

import { DeskWireSchema } from '@quantanamo/contracts/desk-snapshot';

export const SHELL_CACHE = 'orrery-shell-v1';
export const BUNDLE_CACHE = 'orrery-bundle-v1';
export const ASSET_CACHE = 'orrery-asset-v1';

export const BUNDLE_PATHS = ['/api/desk', '/api/ledger'] as const;

export type CachedSky = {
  observedAt: string | null;
  hasCache: boolean;
};

const ptFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** `3:58pm PT`. Null when the timestamp is not a real instant. */
export function formatPacific(iso: string): string | null {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  let hour = '';
  let minute = '';
  let period = '';
  for (const part of ptFormat.formatToParts(date)) {
    if (part.type === 'hour') hour = part.value;
    if (part.type === 'minute') minute = part.value;
    if (part.type === 'dayPeriod') period = part.value;
  }
  if (hour === '' || minute === '' || period === '') return null;
  const suffix = period.replace(/[.\s]/g, '').toLowerCase();
  return `${hour}:${minute}${suffix} PT`;
}

/**
 * Prefer the book's observed_at. If that cell is null, use generated_at.
 * Null when the text is not a desk bundle or neither time parses.
 */
export function skyObservedAtFromJson(text: string): string | null {
  let parsed: ReturnType<typeof JSON.parse>;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const result = DeskWireSchema.safeParse(parsed);
  if (!result.success) return null;
  const observed = result.data.book.observed_at;
  if (observed !== null && formatPacific(observed) !== null) return observed;
  if (formatPacific(result.data.generated_at) !== null) return result.data.generated_at;
  return null;
}

/**
 * Online: no banner.
 * Offline with a real time: "Offline · sky as of 3:58pm PT".
 * Offline with a cached shell but no time: the time is not stored.
 * Offline with nothing cached: no sky stored.
 */
export function offlineSkyBanner(online: boolean, observedAt: string | null, hasCache: boolean): string | null {
  if (online) return null;
  if (observedAt !== null) {
    const formatted = formatPacific(observedAt);
    if (formatted !== null) return `Offline · sky as of ${formatted}`;
  }
  if (hasCache) return 'Offline · sky time not stored';
  return 'Offline · no sky stored';
}

export async function readCachedSky(storage: CacheStorage | null): Promise<CachedSky> {
  if (storage === null) return { observedAt: null, hasCache: false };
  let observedAt: string | null = null;
  let observedMs = Number.NEGATIVE_INFINITY;
  let hasCache = false;
  for (const name of [SHELL_CACHE, BUNDLE_CACHE, ASSET_CACHE]) {
    const cache = await storage.open(name);
    const keys = await cache.keys();
    if (keys.length > 0) hasCache = true;
    if (name !== BUNDLE_CACHE) continue;
    for (const request of keys) {
      const response = await cache.match(request);
      if (!response) continue;
      const at = skyObservedAtFromJson(await response.text());
      if (at === null) continue;
      const ms = Date.parse(at);
      if (ms > observedMs) {
        observedMs = ms;
        observedAt = at;
      }
    }
  }
  return { observedAt, hasCache };
}
