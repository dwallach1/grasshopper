'use client';

import { useEffect } from 'react';

/**
 * SensePresence, loaded after first paint. Same behavior (service worker,
 * offline banner, audio boot); its module graph (Zod, the desk wire schema)
 * leaves the first-load bundle of every route, v1 and v2.
 */
export function SensePresenceLazy() {
  useEffect(() => {
    let alive = true;
    let stop: (() => void) | null = null;
    const start = () => {
      void import('./sense-presence').then((mod) => {
        if (alive) stop = mod.startSensePresence();
      });
    };
    const idle = 'requestIdleCallback' in window ? window.requestIdleCallback(start, { timeout: 2000 }) : null;
    const timer = idle === null ? window.setTimeout(start, 1) : null;
    return () => {
      alive = false;
      if (idle !== null) window.cancelIdleCallback(idle);
      if (timer !== null) window.clearTimeout(timer);
      stop?.();
    };
  }, []);
  return null;
}
