'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';

import { Figure, type FigureProof } from '../figure/figure';
import { TruthCard } from '../figure/truth-card';
import { Island } from '../island/island';
import type { RuleLamp, ShellHome, VoiceView } from './home-model';
import { WaterlineSlot } from './waterline-slot';

const SINCE_KEY = 'orrery-v2-last-seen';

function readSince(): 'first' | 'stored' {
  return window.localStorage.getItem(SINCE_KEY) === null ? 'first' : 'stored';
}

function sinceOnServer(): 'unknown' {
  return 'unknown';
}

function subscribeSince(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

export function WaterlineHome({ home }: { home: ShellHome }) {
  const router = useRouter();
  const [focus, setFocus] = useState(-1);
  const focusRef = useRef(-1);
  const [proof, setProof] = useState<FigureProof | null>(null);
  const [command, setCommand] = useState(false);
  const [query, setQuery] = useState('');
  const since = useSyncExternalStore(subscribeSince, readSince, sinceOnServer);

  useEffect(() => {
    const root = document.querySelector('.v2-root');
    function markKeyboard() {
      root?.setAttribute('data-modality', 'keyboard');
    }
    function markPointer() {
      root?.setAttribute('data-modality', 'pointer');
    }
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        markKeyboard();
        setCommand((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        markKeyboard();
        setCommand(false);
        setProof(null);
        return;
      }
      if (typing) return;
      if (event.key === 'j' || event.key === 'ArrowRight') {
        event.preventDefault();
        markKeyboard();
        move(1);
      } else if (event.key === 'k' || event.key === 'ArrowLeft') {
        event.preventDefault();
        markKeyboard();
        move(-1);
      } else if (event.key === 'g') {
        markKeyboard();
        armGo(event, router);
      }
    }
    function move(step: number) {
      const count = home.filaments.length;
      if (count === 0) return;
      const origin = focusRef.current < 0 ? (step > 0 ? -1 : 0) : focusRef.current;
      const next = (origin + step + count) % count;
      focusRef.current = next;
      setFocus(next);
      const symbol = home.filaments[next]?.symbol;
      if (symbol) document.getElementById(`lot-${symbol}`)?.focus();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', markPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', markPointer);
    };
  }, [home.filaments, router]);

  useEffect(() => {
    function remember() {
      window.localStorage.setItem(SINCE_KEY, home.generatedAt);
    }
    function onVis() {
      if (document.visibilityState === 'hidden') remember();
    }
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', remember);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', remember);
    };
  }, [home.generatedAt]);

  const matches = home.filaments.filter((filament) => filament.symbol.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <div className="v2-frame">
        <nav className="v2-rail" aria-label="Desk">
          <span className="v2-mark" aria-hidden="true"><i /></span>
          <a href="/v2" aria-current="page" aria-label="Home"><span className="v2-ico v2-ico-home" /></a>
          <a href="/tide?ui=v2" aria-label="Tide"><span className="v2-ico v2-ico-tide" /></a>
          <a href="/mind?ui=v2" aria-label="Mind"><span className="v2-ico v2-ico-mind" /></a>
          <button type="button" aria-label="Command" onClick={() => setCommand(true)}><span className="v2-ico v2-ico-cmd" /></button>
        </nav>
        <div className="v2-main">
          <header className="v2-identity">
            <span>{home.steward}</span>
            <span className="v2-dot" aria-hidden="true" />
            <span>{home.last4}</span>
            <span className="v2-identity-age">
              {home.sessionWord}
              <span className="v2-dot" aria-hidden="true" />
              {home.lightAge}
            </span>
          </header>
          <div className="v2-island-slot">
            <Island items={home.island} lightX={home.nearestX} />
          </div>
          <section className="v2-nav-block" aria-label="Net asset value">
            <Figure
              id={home.nav.id}
              text={home.nav.text}
              tone={home.nav.tone}
              size="display"
              trace={home.nav.trace}
              label={`Net asset value ${home.nav.text}`}
              onProof={setProof}
            />
            <p className="v2-subline">
              <span>
                <Figure
                  id={home.day.id}
                  text={home.day.text}
                  tone={home.day.tone}
                  size="body"
                  trace={home.day.trace}
                  label={`Today ${home.day.text}. ${home.day.trace.source}`}
                  onProof={setProof}
                />
                <span className="v2-subword">today</span>
              </span>
              <span className="v2-desk-inline">
                <Figure
                  id={home.sinceStart.id}
                  text={home.sinceStart.text}
                  tone={home.sinceStart.tone}
                  size="body"
                  trace={home.sinceStart.trace}
                  label={`Since start ${home.sinceStart.text}`}
                  onProof={setProof}
                />
                <span className="v2-subword">since start</span>
              </span>
              <span>
                <Figure
                  id={home.fromPeak.id}
                  text={home.fromPeak.text}
                  tone={home.fromPeak.tone}
                  size="body"
                  trace={home.fromPeak.trace}
                  label={`From peak ${home.fromPeak.text}`}
                  onProof={setProof}
                />
                <a className="v2-subword" href={home.peakHref}>from peak</a>
              </span>
              <Spy home={home} onProof={setProof} />
            </p>
          </section>
          <WaterlineSlot
            filaments={home.filaments}
            summary={home.summary}
            focus={focus}
            onFocus={(index) => {
              focusRef.current = index;
              setFocus(index);
            }}
          />
          <div className="v2-rules-phone">
            <Rules lamps={home.lamps} held={home.heldLabel} onProof={setProof} />
          </div>
          <SinceLine state={since} />
        </div>
        <aside className="v2-side">
          <VoiceRows voice={home.voice} onProof={setProof} />
          <LetterRow home={home} />
          <div className="v2-rules-desk">
            <Rules lamps={home.lamps} held={home.heldLabel} onProof={setProof} />
          </div>
        </aside>
      </div>
      <nav className="v2-tabbar v2-glass" aria-label="Desk">
        <a href="/v2" aria-current="page">Home</a>
        <a href="/tide?ui=v2">Tide</a>
        <a href="/mind?ui=v2">Mind</a>
        <button type="button" onClick={() => setCommand(true)}>Cmd</button>
      </nav>
      {command ? (
        <Command
          query={query}
          symbols={matches.map((filament) => filament.symbol)}
          onQuery={setQuery}
          onClose={() => setCommand(false)}
          onPick={(symbol) => {
            setCommand(false);
            const index = home.filaments.findIndex((filament) => filament.symbol === symbol);
            if (index >= 0) {
              setFocus(index);
              document.getElementById(`lot-${symbol}`)?.focus();
            }
          }}
        />
      ) : null}
      {proof ? <TruthCard proof={proof} lightAge={home.lightAge} onClose={() => setProof(null)} /> : null}
    </>
  );
}

function Spy({ home, onProof }: { home: ShellHome; onProof: (proof: FigureProof) => void }) {
  if (home.spy.value === null) {
    return (
      <button
        type="button"
        className="v2-spy v2-desk-inline"
        onClick={() => onProof({
          id: 'spy',
          source: home.spy.source,
          rowId: home.spy.rowId,
          value: 'no signal',
          observedAt: home.spy.observedAt,
          missingReason: home.spy.missingReason,
        })}
      >
        <span className="v2-hatch-label">SPY no signal</span>
      </button>
    );
  }
  return null;
}

function SinceLine({ state }: { state: 'unknown' | 'first' | 'stored' }) {
  const reason = state === 'stored'
    ? 'visit diff is not wired on this shell'
    : 'no prior visit stored on this screen';
  return (
    <p className="v2-since">
      <span className="v2-hatch-label">no signal</span>
      <span>since you looked</span>
      <span className="v2-sr">{state === 'unknown' ? '' : reason}</span>
    </p>
  );
}

function VoiceRows({ voice, onProof }: { voice: readonly VoiceView[]; onProof: (proof: FigureProof) => void }) {
  return (
    <div className="v2-voice">
      <p className="v2-kicker">Voice</p>
      {voice.map((row) => (
        <article key={row.trace.rowId ?? row.timeLabel} className="v2-voice-row">
          <button
            type="button"
            onClick={(event) => {
              if (!event.altKey) {
                event.currentTarget.classList.toggle('is-open');
                return;
              }
              onProof({
                id: row.trace.rowId ?? 'voice',
                source: row.trace.source,
                rowId: row.trace.rowId,
                value: row.text,
                observedAt: row.trace.observedAt,
                missingReason: row.trace.missingReason,
              });
            }}
          >
            <span className="v2-voice-glyph" aria-hidden="true">{row.glyph}</span>
            <span className="v2-voice-text">{row.text}</span>
            <time dateTime={row.trace.observedAt ?? undefined}>{row.timeLabel}</time>
          </button>
        </article>
      ))}
    </div>
  );
}

function LetterRow({ home }: { home: ShellHome }) {
  if (home.letter === null) {
    return (
      <p className="v2-letter">
        <span className="v2-hatch-label">no signal</span>
        <span>Letter</span>
      </p>
    );
  }
  return (
    <a className="v2-letter" href={home.letter.href}>
      <span className="v2-letter-label">Letter · {home.letter.label}</span>
      <span className="v2-letter-body">{home.letter.body}</span>
      <span className="v2-chevron" aria-hidden="true">›</span>
    </a>
  );
}

function Rules({
  lamps,
  held,
  onProof,
}: {
  lamps: readonly RuleLamp[];
  held: string;
  onProof: (proof: FigureProof) => void;
}) {
  return (
    <section className="v2-rules" aria-label="Constitution">
      <div className="v2-lamps">
        {lamps.map((lamp) => (
          <button
            key={lamp.id}
            type="button"
            className="v2-lamp"
            data-state={lamp.state}
            aria-label={`${lamp.label}. ${lamp.detail}`}
            onClick={(event) => {
              if (!event.altKey) return;
              onProof({
                id: lamp.id,
                source: lamp.trace.source,
                rowId: lamp.trace.rowId,
                value: lamp.trace.value === null ? 'no signal' : String(lamp.trace.value),
                observedAt: lamp.trace.observedAt,
                missingReason: lamp.trace.missingReason,
              });
            }}
          />
        ))}
        <span>{held}</span>
      </div>
      <ul className="v2-rule-list">
        {lamps.map((lamp) => (
          <li key={lamp.id} data-state={lamp.state}>
            <i />
            {lamp.detail}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Command({
  query,
  symbols,
  onQuery,
  onClose,
  onPick,
}: {
  query: string;
  symbols: readonly string[];
  onQuery: (value: string) => void;
  onClose: () => void;
  onPick: (symbol: string) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  return (
    <div className="v2-command-layer" role="presentation">
      <div className="v2-command" role="dialog" aria-label="Command">
        <input
          ref={field}
          value={query}
          placeholder="Symbol"
          aria-label="Symbol"
          onChange={(event) => onQuery(event.target.value)}
        />
        <ul>
          {symbols.map((symbol) => (
            <li key={symbol}>
              <button type="button" onClick={() => onPick(symbol)}>{symbol}</button>
            </li>
          ))}
        </ul>
        <button type="button" className="v2-truth-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

function armGo(event: KeyboardEvent, router: { push: (href: string) => void }) {
  function finish(next: KeyboardEvent) {
    document.removeEventListener('keydown', finish);
    const key = next.key.toLowerCase();
    if (key === 'h') router.push('/v2');
    if (key === 't') router.push('/tide?ui=v2');
    if (key === 'm') router.push('/mind?ui=v2');
  }
  document.addEventListener('keydown', finish, { once: true });
  event.preventDefault();
}
