'use client';

/**
 * In-memory router. Every route reads the same store, so a switch is a state
 * change, not a fetch. URLs stay real (/lot/AVGO, /letter/2026-12-16) and the
 * Worker hands any of them the same static shell.
 */
import { useSyncExternalStore, type MouseEvent } from 'react';

export type Route =
  | { view: 'pulse' }
  | { view: 'tide' }
  | { view: 'mind' }
  | { view: 'lot'; symbol: string }
  | { view: 'letter'; date: string | null };

export type Location = { route: Route; sheet: string | null; path: string };

export function parseLocation(pathname: string, search: string): Location {
  const path = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const sheetRaw = params.get('lot');
  const sheet = sheetRaw && /^[A-Za-z.\-]{1,10}$/.test(sheetRaw) ? sheetRaw.toUpperCase() : null;
  const seg = path.split('/').filter(Boolean);
  let route: Route = { view: 'pulse' };
  if (seg[0] === 'tide') route = { view: 'tide' };
  else if (seg[0] === 'mind') route = { view: 'mind' };
  else if (seg[0] === 'lot' && seg[1]) route = { view: 'lot', symbol: decodeURIComponent(seg[1]).toUpperCase() };
  else if (seg[0] === 'letter') route = { view: 'letter', date: seg[1] && /^\d{4}-\d{2}-\d{2}$/.test(seg[1]) ? seg[1] : null };
  return { route, sheet, path };
}

export function hrefOf(route: Route): string {
  switch (route.view) {
    case 'pulse': return '/';
    case 'tide': return '/tide';
    case 'mind': return '/mind';
    case 'lot': return '/lot/' + encodeURIComponent(route.symbol);
    case 'letter': return route.date ? '/letter/' + route.date : '/letter';
  }
}

const listeners = new Set<() => void>();
let current: Location | null = null;
let currentKey = '';

function read(): Location {
  if (typeof window === 'undefined') return parseLocation('/', '');
  const key = window.location.pathname + window.location.search;
  if (!current || key !== currentKey) {
    currentKey = key;
    current = parseLocation(window.location.pathname, window.location.search);
  }
  return current;
}

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  if (listeners.size === 1) window.addEventListener('popstate', emit);
  return () => {
    listeners.delete(l);
    if (!listeners.size) window.removeEventListener('popstate', emit);
  };
}

export function navigate(href: string, opts?: { replace?: boolean; keepScroll?: boolean }): void {
  const before = window.location.pathname;
  if (opts?.replace) window.history.replaceState(null, '', href);
  else window.history.pushState(null, '', href);
  emit();
  const after = window.location.pathname;
  if (!opts?.keepScroll && before !== after) window.scrollTo({ top: 0 });
}

export function openSheet(symbol: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set('lot', symbol);
  navigate(url.pathname + url.search, { keepScroll: true });
}

export function closeSheet(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('lot');
  navigate(url.pathname + url.search, { keepScroll: true, replace: false });
}

export function useLocation(initialPath: string): Location {
  return useSyncExternalStore(subscribe, read, () => parseLocation(initialPath, ''));
}

/** Click handler for in-app anchors: modifier clicks still open a new tab. */
export function onLink(href: string) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(href);
  };
}
