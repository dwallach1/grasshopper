'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * snapshot: the static first paint (the stored 2026-12-14 fixture), before any read.
 * live: the latest /api/desk/v2 payload.
 * failed: the live read failed; the page keeps the stored snapshot and says so.
 */
export type LiveState = 'snapshot' | 'live' | 'failed';

export type Live<T> = { readonly data: T | null; readonly state: LiveState; readonly status: number | null };

const TIMEOUT_MS = 12_000;

/** A non-2xx answer; the status is shown, the snapshot stays. */
class LiveReadError extends Error {
  constructor(readonly status: number) {
    super('live read ' + status);
  }
}
const REFRESH_MS = 60_000;

/**
 * Read a v2 payload from /api/desk/v2/* (the public Worker in production, the
 * Next route handler in dev). Refreshes when the tab comes back and once a
 * minute while visible. Never invents: a failed read keeps what was shown.
 */
export function useLive<T>(path: string | null, initial: T | null, options: { readonly refresh?: boolean } = {}): Live<T> {
  const refresh = options.refresh ?? true;
  const [live, setLive] = useState<Live<T>>({ data: initial, state: 'snapshot', status: null });
  const pathRef = useRef(path);

  useEffect(() => {
    pathRef.current = path;
    if (path === null) return;
    let alive = true;
    let inflight: AbortController | null = null;
    const read = () => {
      inflight?.abort();
      const controller = new AbortController();
      inflight = controller;
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      fetch(path, { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } })
        .then(async (res) => {
          if (!res.ok) throw new LiveReadError(res.status);
          const body: unknown = await res.json();
          if (!alive || controller !== inflight) return;
          // SAFETY: /api/desk/v2/<view> answers this view's payload type on 200 (lib/desk-v2/live/project.ts).
          setLive({ data: body as T, state: 'live', status: res.status });
        })
        .catch((error: Error) => {
          if (!alive || controller !== inflight) return;
          const status = error instanceof LiveReadError ? error.status : null;
          setLive((current) => (current.state === 'live' ? current : { ...current, state: 'failed', status }));
        })
        .finally(() => clearTimeout(timer));
    };
    read();
    const onVisible = () => {
      if (document.visibilityState === 'visible') read();
    };
    document.addEventListener('visibilitychange', onVisible);
    const every = refresh
      ? setInterval(() => {
        if (document.visibilityState === 'visible') read();
      }, REFRESH_MS)
      : undefined;
    return () => {
      alive = false;
      inflight?.abort();
      clearInterval(every);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [path, refresh]);

  return live;
}
