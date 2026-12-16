'use client';

/**
 * Client store for desk.raw.v3. The raw rows are fetched once, kept in memory
 * (every route switch is instant), mirrored to localStorage (a return visit
 * paints the last book before the network answers), and refreshed with
 * If-None-Match only while the tab is visible. A 304 costs no body, no parse,
 * no re-render. The Worker answers from the edge cache, so none of this ever
 * reaches Postgres more than a few times a minute.
 */
import { useSyncExternalStore } from 'react';

import { RAW_SCHEMA, type RawDesk } from '../../lib/desk-v3/types';

export const RAW_URL = process.env.NEXT_PUBLIC_DESK_RAW_URL || '/api/desk/raw';
const STORAGE_KEY = 'desk.raw.v3';
const REFRESH_MS = 30_000;
const VISIBLE_MIN_GAP_MS = 10_000;

export type StoreState = {
  status: 'boot' | 'ready' | 'error';
  raw: RawDesk | null;
  etag: string | null;
  /** When the browser last heard from the edge (200 or 304). */
  checkedAt: number | null;
  /** The edge's copy is from the upstream's last good read. */
  stale: boolean;
  /** Painted from localStorage; the network has not answered yet. */
  fromDisk: boolean;
  error: string | null;
};

const BOOT: StoreState = { status: 'boot', raw: null, etag: null, checkedAt: null, stale: false, fromDisk: false, error: null };

let state: StoreState = BOOT;
const listeners = new Set<() => void>();
let started = false;
let timer: number | undefined;
let inflight: Promise<void> | null = null;

function set(next: Partial<StoreState>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function valid(v: unknown): v is RawDesk {
  return typeof v === 'object' && v !== null && (v as RawDesk).schema === RAW_SCHEMA && typeof (v as RawDesk).tables === 'object';
}

function hydrateFromDisk(): void {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return;
    const saved = JSON.parse(text) as { etag?: string; raw?: unknown };
    if (valid(saved.raw)) set({ status: 'ready', raw: saved.raw, etag: saved.etag ?? null, fromDisk: true });
  } catch {
    // a corrupt cache is just a cold start
  }
}

function persist(raw: RawDesk, etag: string | null): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ etag, raw }));
  } catch {
    // quota: the in-memory copy still serves this session
  }
}

export function refresh(): Promise<void> {
  inflight ??= (async () => {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (state.etag && state.raw) headers['If-None-Match'] = state.etag;
      const res = await fetch(RAW_URL, { headers, cache: 'no-store' });
      const stale = res.headers.get('x-desk-stale') === '1';
      if (res.status === 304 && state.raw) {
        set({ checkedAt: Date.now(), stale, fromDisk: false, error: null, status: 'ready' });
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const raw = (await res.json()) as unknown;
      if (!valid(raw)) throw new Error('unexpected payload');
      const etag = res.headers.get('etag');
      set({ status: 'ready', raw, etag, checkedAt: Date.now(), stale, fromDisk: false, error: null });
      persist(raw, etag);
    } catch (error) {
      set({ status: state.raw ? 'ready' : 'error', error: error instanceof Error ? error.message : 'network error' });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function visible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  hydrateFromDisk();
  void refresh();
  timer = window.setInterval(() => {
    if (visible()) void refresh();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (visible() && (state.checkedAt === null || Date.now() - state.checkedAt > VISIBLE_MIN_GAP_MS)) void refresh();
  });
  window.addEventListener('online', () => void refresh());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
      started = false;
    }
  };
}

export function useStore(): StoreState {
  return useSyncExternalStore(subscribe, () => state, () => BOOT);
}

/** A ticking clock for "12s ago" labels; one interval shared by every caller. */
const clockListeners = new Set<() => void>();
let clockNow = 0;
let clockTimer: number | undefined;
function subscribeClock(l: () => void): () => void {
  clockListeners.add(l);
  if (clockTimer === undefined && typeof window !== 'undefined') {
    clockNow = Date.now();
    clockTimer = window.setInterval(() => {
      clockNow = Date.now();
      for (const x of clockListeners) x();
    }, 5_000);
  }
  return () => {
    clockListeners.delete(l);
    if (!clockListeners.size && clockTimer !== undefined) {
      window.clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, () => clockNow || Date.now(), () => 0);
}

/** Wall clock outside React render purity rules (derivation stamps, fallbacks). */
export function wallClock(): number {
  return Date.now();
}
