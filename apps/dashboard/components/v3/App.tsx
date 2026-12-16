'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { deriveDesk } from '../../lib/desk-v3/derive';
import { ago, clock } from '../../lib/desk-v3/format';
import { LetterView } from './Letter';
import { LotView } from './LotView';
import { Mind } from './Mind';
import { Palette } from './Palette';
import { Pulse } from './Pulse';
import { Tide } from './Tide';
import { closeSheet, hrefOf, useLocation, type Route } from './router';
import { refresh, useNow, useStore, wallClock } from './store';
import { Go, Skeleton } from './ui';

const NAV: Array<{ view: Route['view']; label: string; href: string; icon: string }> = [
  { view: 'pulse', label: 'Pulse', href: '/', icon: 'M3 12h4l2-6 4 12 2-6h6' },
  { view: 'tide', label: 'Tide', href: '/tide', icon: 'M3 17c3 0 3-4 6-4s3 4 6 4 3-8 6-8' },
  { view: 'mind', label: 'Mind', href: '/mind', icon: 'M12 4a6 6 0 0 0-4 10.5V18h8v-3.5A6 6 0 0 0 12 4zM10 21h4' },
  { view: 'letter', label: 'Letter', href: '/letter', icon: 'M4 6h16v12H4zM4 7l8 6 8-6' },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function DeskApp({ initialPath }: { initialPath: string }) {
  const store = useStore();
  const loc = useLocation(initialPath);
  const now = useNow();
  const [palette, setPalette] = useState(false);
  // Derivation runs once per new raw payload (a 304 keeps the same object).
  const desk = useMemo(() => (store.raw ? deriveDesk(store.raw, wallClock()) : null), [store.raw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      else if (e.key === '/' && !typing) { e.preventDefault(); setPalette(true); }
      else if (e.key === 'Escape' && loc.sheet) closeSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loc.sheet]);

  useEffect(() => {
    const titles: Record<Route['view'], string> = { pulse: 'Pulse', tide: 'Tide', mind: 'Mind', lot: 'Lot', letter: 'Letter' };
    const r = loc.route;
    document.title = (r.view === 'lot' ? r.symbol : r.view === 'letter' && r.date ? 'Letter ' + r.date : titles[r.view]) + ' · Orrery';
  }, [loc.route]);

  const active = loc.route.view === 'lot' ? 'pulse' : loc.route.view;
  const openPalette = useCallback(() => setPalette(true), []);

  return (
    <div className="v3">
      <div className="v3-glow" aria-hidden="true" />
      <header className="topbar">
        <div className="topbar-in">
          <Go href="/" className="brand" ariaLabel="Orrery home">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity=".35" /><path d="M2 13c3 0 4-2 6-2s3 3 5 3 4-4 9-4" fill="none" stroke="var(--lumen)" strokeWidth="1.8" strokeLinecap="round" /></svg>
            <span>Orrery</span>
          </Go>
          <nav className="tabs" aria-label="Views">
            {NAV.map((n) => (
              <Go key={n.view} href={n.href} className={'tab' + (active === n.view ? ' on' : '')}>{n.label}</Go>
            ))}
          </nav>
          <div className="topbar-r">
            <LiveStatus checkedAt={store.checkedAt} asOf={desk?.book.asOf ?? null} stale={store.stale} fromDisk={store.fromDisk} error={store.error} now={now} />
            <button type="button" className="kbtn" onClick={openPalette} aria-label="Open command palette">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <span className="kbtn-t">Search</span>
              <kbd>⌘K</kbd>
            </button>
          </div>
        </div>
      </header>

      <main className="main" id="waterline">
        {desk ? (
          <View route={loc.route} desk={desk} now={now} />
        ) : store.status === 'error' ? (
          <div className="boot-err">
            <h1>The ledger did not answer.</h1>
            <p className="muted">{store.error}. Nothing is shown rather than a guess.</p>
            <button type="button" className="btn" onClick={() => void refresh()}>Try again</button>
          </div>
        ) : (
          <BootSkeleton />
        )}
      </main>

      <nav className="bottomnav" aria-label="Views">
        {NAV.map((n) => (
          <Go key={n.view} href={n.href} className={'bn' + (active === n.view ? ' on' : '')}>
            <Icon d={n.icon} />
            <span>{n.label}</span>
          </Go>
        ))}
        <button type="button" className="bn" onClick={openPalette} aria-label="Search">
          <Icon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5" />
          <span>Search</span>
        </button>
      </nav>

      {desk && loc.sheet ? <Sheet symbol={loc.sheet}><LotView desk={desk} symbol={loc.sheet} compact /></Sheet> : null}
      <Palette desk={desk} open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

function View({ route, desk, now }: { route: Route; desk: NonNullable<ReturnType<typeof deriveDesk>>; now: number }) {
  switch (route.view) {
    case 'pulse': return <Pulse desk={desk} now={now} />;
    case 'tide': return <Tide desk={desk} />;
    case 'mind': return <Mind desk={desk} now={now} />;
    case 'lot': return <LotView key={route.symbol} desk={desk} symbol={route.symbol} />;
    case 'letter': return <LetterView key={route.date ?? 'latest'} desk={desk} date={route.date} />;
  }
}

function Sheet({ symbol, children }: { symbol: string; children: React.ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="sheet-scrim" onMouseDown={() => closeSheet()} role="presentation">
      <aside className="sheet" role="dialog" aria-modal="true" aria-label={symbol} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sheet-grab" aria-hidden="true" />
        <div className="sheet-bar">
          <Go href={hrefOf({ view: 'lot', symbol })} className="link">Open full page ↗</Go>
          <button type="button" className="sheet-x" onClick={() => closeSheet()} aria-label="Close">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
      </aside>
    </div>
  );
}

function LiveStatus({ checkedAt, asOf, stale, fromDisk, error, now }: { checkedAt: number | null; asOf: string | null; stale: boolean; fromDisk: boolean; error: string | null; now: number }) {
  const state = error && !checkedAt ? 'down' : stale || error ? 'stale' : fromDisk || !checkedAt ? 'sync' : 'live';
  const label = state === 'live' ? 'Live' : state === 'sync' ? 'Syncing' : state === 'stale' ? 'Stale' : 'Offline';
  return (
    <span className={'live live-' + state} title={checkedAt ? 'Checked ' + new Date(checkedAt).toLocaleTimeString() : undefined}>
      <span className="live-dot" />
      <span>{label}</span>
      <span className="live-t">marked {asOf ? clock(asOf) : 'no signal'}{now && checkedAt ? ' · ' + ago(new Date(checkedAt).toISOString(), now) : ''}</span>
    </span>
  );
}

function BootSkeleton() {
  return (
    <div className="pulse boot" aria-busy="true" aria-label="Loading the book">
      <section className="hero">
        <div className="hero-main">
          <Skeleton h={14} w={180} />
          <Skeleton h={64} w={340} />
          <Skeleton h={18} w={420} />
        </div>
      </section>
      <div className="stats4">{[0, 1, 2, 3].map((i) => <div key={i} className="stat"><Skeleton h={78} /></div>)}</div>
      <div className="card"><Skeleton h={260} /></div>
    </div>
  );
}
