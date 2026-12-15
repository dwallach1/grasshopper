'use client';

import { PUBLIC_LIVE_INTERVAL_MS } from '@quantanamo/contracts/desk-snapshot';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';

import { fetchDeskPayload } from '../../../lib/desk-client';
import type { DeskPayload } from '../../../lib/ledger-types';
import { lightAge } from './format';
import { ChronoscopePane } from './chronoscope-pane';
import { CommandOrb } from './command-orb';
import { DeploymentDial } from './dial';
import { Island } from './island';
import { LetterPane } from './letter-pane';
import { LotPane } from './lot-pane';
import {
  dialModel,
  headerNav,
  islandFacts,
  islandLine,
  letterFor,
  letterMissing,
  lotIdFromPath,
  lotStory,
  navIsDim,
  paneFromPath,
  passTally,
  replayFromDesk,
  searchStored,
  storedHits,
  type PaneId,
} from './model';
import { NarrationStream } from './narration';
import { Num } from './num';
import { PassesPane } from './passes-pane';
import { ProofRoot } from './proof';
import { SceneSlot } from './scene-slot';
import { SettingsPane } from './settings-pane';
import './orrery.css';

export function OrreryShell({
  initial,
  publicView,
  email,
}: {
  initial: DeskPayload | null;
  publicView: boolean;
  email: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [desk, setDesk] = useState<DeskPayload | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [help, setHelp] = useState(false);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const start = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 30000);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let stop = false;
    const load = () => {
      void fetchDeskPayload()
        .then((payload) => {
          if (stop) return;
          setDesk((prev) => (prev && prev.generated_at === payload.generated_at ? prev : payload));
          setError(null);
        })
        .catch((caught) => {
          if (!stop) setError(caught instanceof Error ? caught.message : 'Desk ledger unavailable');
        });
    };
    load();
    const id = window.setInterval(load, PUBLIC_LIVE_INTERVAL_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [initial, publicView]);

  useEffect(() => {
    let armed = '';
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPalette((open) => !open);
        return;
      }
      if (event.key === '?' && !typing) {
        setHelp((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        setPalette(false);
        setHelp(false);
        return;
      }
      if (typing) return;
      if (armed === 'g') {
        const href = goHref(event.key.toLowerCase());
        armed = '';
        if (href) {
          setPalette(false);
          visit(router, href);
        }
        return;
      }
      if (event.key.toLowerCase() === 'g') armed = 'g';
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  const pane = paneFromPath(pathname);
  const hits = useMemo(() => (desk ? storedHits(desk) : []), [desk]);
  const matched = useMemo(() => searchStored(hits, query), [hits, query]);

  function go(href: string) {
    setPalette(false);
    visit(router, href);
  }

  if (!desk && error) {
    return (
      <main className="orrery skeleton">
        <div>
          <div className="bar" />
          <p className="voice">Live ledger unavailable.</p>
          <p className="meta">{error}</p>
        </div>
      </main>
    );
  }

  if (!desk) {
    return (
      <main className="orrery skeleton" aria-busy="true">
        <div>
          <div className="bar" />
          <p className="meta">Reading the ledger</p>
        </div>
      </main>
    );
  }

  const facts = islandFacts(desk);
  const line = islandLine(facts, now);
  const nav = headerNav(desk);
  const dim = now !== null && navIsDim(nav.asOf, now);
  const letter = letterFor(desk.orrery);
  const tally = passTally(desk.orrery, now ?? Date.parse(desk.generated_at));
  const replay = replayFromDesk(desk);
  const story = lotStory(desk.orrery, lotIdFromPath(pathname) ?? '');
  const age = now !== null ? lightAge(nav.asOf, now) : null;

  return (
    <ProofRoot now={now}>
      <div className="orrery">
        <div className="orrery-frame">
          <div className="orrery-stage">
            <div className="orrery-column">
              <SceneBoundary>
                <SceneSlot
                  desk={desk}
                  now={now}
                  onSelectLot={(lotId) => go(`/lot/${lotId}`)}
                />
              </SceneBoundary>
              <Island line={line} />
              <div className="nav-read">
              <Num proof={nav} dim={dim && nav.missing === null} />
              <span className="light-age">{age ? `light age ${age}` : 'light age not stored'}</span>
              {email ? <span className="meta">{email}</span> : null}
              </div>
            </div>
            <aside className="orrery-rail">
              <Pane
                pane={pane}
                desk={desk}
                letterMissingReason={letterMissing(desk.orrery)}
                letter={letter}
                tally={tally}
                replay={replay}
                story={story}
              />
            </aside>
          </div>
          <nav className="orrery-dock" aria-label="Orrery">
            <Link href="/" aria-current={pane === 'home' ? 'page' : undefined}>Home<kbd>G H</kbd></Link>
            <Link href="/letter" aria-current={pane === 'letter' ? 'page' : undefined}>Letter<kbd>G L</kbd></Link>
            <Link href="/passes" aria-current={pane === 'passes' ? 'page' : undefined}>Passes<kbd>G P</kbd></Link>
            <Link href="/chronoscope" aria-current={pane === 'chronoscope' ? 'page' : undefined}>Time<kbd>G C</kbd></Link>
            <Link href="/settings" aria-current={pane === 'settings' ? 'page' : undefined}>Senses<kbd>G S</kbd></Link>
            <button type="button" onClick={() => setPalette(true)}>Search<kbd>⌘K</kbd></button>
          </nav>
        </div>
        {help ? (
          <aside className="glass help">
            <p className="pane-title">Keys</p>
            <p className="meta">⌘K search stored text</p>
            <p className="meta">G then H L P C S</p>
            <p className="meta">Alt-click or long-press a number</p>
          </aside>
        ) : null}
        <CommandOrb
          open={palette}
          query={query}
          hits={matched}
          onQuery={setQuery}
          onClose={() => setPalette(false)}
          onGo={go}
        />
      </div>
    </ProofRoot>
  );
}

function Pane({
  pane,
  desk,
  letter,
  letterMissingReason,
  tally,
  replay,
  story,
}: {
  pane: PaneId;
  desk: DeskPayload;
  letter: ReturnType<typeof letterFor>;
  letterMissingReason: string | null;
  tally: ReturnType<typeof passTally>;
  replay: ReturnType<typeof replayFromDesk>;
  story: ReturnType<typeof lotStory>;
}) {
  if (pane === 'letter') return <LetterPane letter={letter} missing={letterMissingReason} />;
  if (pane === 'passes') {
    return <PassesPane tally={tally} missing={desk.orrery?.timeline.missing_reason ?? null} />;
  }
  if (pane === 'chronoscope') return <ChronoscopePane timeline={replay?.timeline ?? null} />;
  if (pane === 'settings') return <SettingsPane />;
  if (pane === 'lot') return <LotPane story={story} />;
  return (
    <>
      <DeploymentDial dial={dialModel(desk)} />
      <NarrationStream
        rows={desk.orrery?.narration.value ?? null}
        bundle={desk.orrery}
        missing={desk.orrery?.narration.missing_reason ?? (desk.orrery ? null : 'not_stored')}
        limit={6}
      />
      <LetterPane letter={letter} missing={letterMissingReason} compact />
    </>
  );
}

function visit(router: { push: (href: string) => void }, href: string) {
  router.push(href);
}

function goHref(key: string): string | null {
  switch (key) {
    case 'h': return '/';
    case 'l': return '/letter';
    case 'p': return '/passes';
    case 'c': return '/chronoscope';
    case 's': return '/settings';
    case 'b': return '/book';
    default: return null;
  }
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div className="orrery-sky"><p className="meta">Scene unavailable</p></div>;
    }
    return this.props.children;
  }
}
