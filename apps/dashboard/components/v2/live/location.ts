'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
}

/** location.pathname + search on the client, '' on the server (static export has no request). */
export function useLocationKey(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname + window.location.search, () => '');
}

export function queryParam(key: string, name: string): string | null {
  const at = key.indexOf('?');
  if (at < 0) return null;
  return new URLSearchParams(key.slice(at + 1)).get(name);
}

/** The segment after /prefix/ in the path (e.g. MCO in /lot/MCO), else null. */
export function pathSegment(key: string, prefix: string): string | null {
  const path = key.split('?')[0] ?? '';
  const parts = path.split('/').filter((part) => part !== '');
  if (parts[0] !== prefix || parts[1] === undefined) return null;
  try {
    return decodeURIComponent(parts[1]);
  } catch {
    return null;
  }
}
