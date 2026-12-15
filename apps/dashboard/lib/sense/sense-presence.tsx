'use client';

import { useEffect } from 'react';

import {
  bootSense,
  paintOfflineBanner,
  parseOfflineEvent,
  refreshOfflineBanner,
  registerServiceWorker,
  rememberStore,
} from './presence';
import { offlineSkyBanner } from './offline';

/**
 * Registers the worker and the audio desk. Does not start sound or ask for push.
 * Returns the cleanup. Split out so the root layout can load this module after
 * first paint (sense-presence-lazy.tsx) instead of shipping it, Zod and the desk
 * wire schema in every route's first-load JavaScript.
 */
export function startSensePresence(): () => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  bootSense(rememberStore(), reduced.matches);
  const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  registerServiceWorker(worker);
  const onMotion = () => {
    bootSense(rememberStore(), reduced.matches);
  };
  reduced.addEventListener('change', onMotion);
  const onOffline = () => {
    const cachesApi = 'caches' in window ? window.caches : null;
    void refreshOfflineBanner(false, cachesApi);
  };
  const onOnline = () => {
    paintOfflineBanner(null);
  };
  window.addEventListener('offline', onOffline);
  window.addEventListener('online', onOnline);
  const onMessage = (event: MessageEvent) => {
    const message = parseOfflineEvent(event);
    if (message === null) return;
    paintOfflineBanner(offlineSkyBanner(false, message.observedAt, message.hasCache));
  };
  worker?.addEventListener('message', onMessage);
  if (!navigator.onLine) onOffline();
  return () => {
    reduced.removeEventListener('change', onMotion);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('online', onOnline);
    worker?.removeEventListener('message', onMessage);
  };
}

export function SensePresence() {
  useEffect(() => startSensePresence(), []);
  return null;
}
