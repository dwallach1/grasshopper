'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import type { DayOne } from '../../../lib/desk-v2/types';
import { layout as layoutOf } from '../../../lib/waterline/layout';
import { proofOf, type FigureProof } from '../figure/figure';
import { TruthCard } from '../figure/truth-card';
import { Waterline, type Ripple, type WaterlineHandle } from '../waterline';

import { V2Nav } from './nav';
import { Odometer } from './Odometer';
import { Shore } from './Shore';
import { TIDE_SPEEDS, elapsedFor, playheadAt, sameDates, sessionAt, type TidePack, type TideSession, type TideSpeed, type TideVoice } from './model';
import { money, pacific, sessionDay, sessionLong, signedMoney, signedPct, signedPoints } from './text';

const WIDE = '(min-width: 1080px)';
const REDUCED = '(prefers-reduced-motion: reduce)';
const RIPPLE_MS = 1600;
const RISE_MS = 700;
const PULL_PX = 56;

function subscribe(query: string) {
  return (onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  };
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(subscribe(query), () => window.matchMedia(query).matches, () => false);
}

function useWidth(ref: React.RefObject<HTMLElement | null>, fallback: number): number {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (node === null) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined && next > 0) setWidth(Math.round(next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

type Label = { readonly key: string; readonly x: number; readonly symbol: string; readonly pnl: number };

type TideStats = { startedAt: number | null; finishedAt: number | null; durationMs: number | null; sessionsShown: number };

declare global {
  interface Window {
    __tide?: TideStats;
  }
}

export type TideProps = {
  readonly pack: TidePack;
  readonly dayOne: DayOne;
  readonly steward: string;
  readonly last4: string | null;
  /** Session to open on (deep link). Null opens on the last stored session. */
  readonly initialIndex: number | null;
  /** The requested ?d= could not be matched to a stored session. */
  readonly missedDate: string | null;
  readonly autoplay: boolean;
};

function glyphOf(kind: string | null): string {
  switch (kind) {
    case 'decision':
      return '○';
    case 'fill':
      return '·';
    default:
      return '◇';
  }
}

export function Tide({ pack, dayOne, steward, last4, initialIndex, missedDate, autoplay }: TideProps) {
  const count = pack.sessions.length;
  const lastIndex = Math.max(0, count - 1);
  const wide = useMedia(WIDE);
  const reduced = useMedia(REDUCED);
  const startAt = autoplay ? 0 : initialIndex ?? lastIndex;
  const [playhead, setPlayhead] = useState(startAt);
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState<TideSpeed>(1);
  const [played, setPlayed] = useState(false);
  const [rising, setRising] = useState(autoplay);
  const [proof, setProof] = useState<FigureProof | null>(null);

  const seaRef = useRef<HTMLDivElement | null>(null);
  const shoreRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<WaterlineHandle | null>(null);
  const elapsedRef = useRef(elapsedFor(startAt, count, 1, pack.playMs));
  const ripplesRef = useRef<Ripple[]>([]);
  const shownRef = useRef(startAt);
  const statsRef = useRef<TideStats>({ startedAt: null, finishedAt: null, durationMs: null, sessionsShown: 0 });
  const pullRef = useRef<{ y: number; id: number } | null>(null);

  const landingNow = sessionAt(playhead, count) === lastIndex && !playing;
  const seaWidth = useWidth(seaRef, wide ? 1000 : 353);
  const shoreWidth = useWidth(shoreRef, wide ? 1000 : 353);
  const seaHeight = wide ? 430 : landingNow ? 224 : 236;
  const shoreHeight = wide ? 172 : landingNow ? 88 : 96;

  const index = sessionAt(playhead, count);
  const session: TideSession | undefined = pack.sessions[index];
  const atEnd = index === lastIndex;
  const landing = atEnd && !playing;

  // ---------- transport ----------

  const stop = useCallback(() => setPlaying(false), []);

  const play = useCallback(
    (fromStart: boolean) => {
      if (count <= 1) return;
      if (fromStart || sessionAt(playheadAt(elapsedRef.current, count, speed, pack.playMs), count) >= count - 1) {
        elapsedRef.current = 0;
        shownRef.current = 0;
        setPlayhead(0);
        ripplesRef.current = [];
        handleRef.current?.setRipples([]);
        statsRef.current = { startedAt: null, finishedAt: null, durationMs: null, sessionsShown: 1 };
        if (!reduced) setRising(true);
      }
      if (reduced) return;
      setPlaying(true);
    },
    [count, speed, pack.playMs, reduced],
  );

  // the clock: wall time from the first painted frame, so 45 s is 45 s on any display rate
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const stats = statsRef.current;
      if (stats.startedAt === null) {
        stats.startedAt = now - elapsedRef.current * speed;
        window.__tide = { ...stats };
      }
      elapsedRef.current += last === null ? 0 : now - last;
      last = now;
      const head = playheadAt(elapsedRef.current, count, speed, pack.playMs);
      setPlayhead(head);
      if (head >= count - 1) {
        stats.finishedAt = now;
        stats.durationMs = stats.startedAt === null ? null : now - stats.startedAt;
        window.__tide = { ...stats };
        setPlaying(false);
        setPlayed(true);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, count, speed, pack.playMs]);

  useEffect(() => {
    if (!rising) return;
    const timer = window.setTimeout(() => setRising(false), RISE_MS);
    return () => window.clearTimeout(timer);
  }, [rising]);

  // pause when the page hides: the clock must not jump when it comes back
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [stop]);

  const seek = useCallback(
    (head: number) => {
      const clamped = Math.min(count - 1, Math.max(0, head));
      elapsedRef.current = elapsedFor(0, count, speed, pack.playMs) + (count <= 1 ? 0 : (clamped / (count - 1)) * (pack.playMs / speed));
      shownRef.current = sessionAt(clamped, count);
      setPlayhead(clamped);
    },
    [count, speed, pack.playMs],
  );

  const step = useCallback(
    (delta: number) => {
      stop();
      seek(sessionAt(playheadAt(elapsedRef.current, count, speed, pack.playMs), count) + delta);
    },
    [stop, seek, count, speed, pack.playMs],
  );

  const changeSpeed = useCallback(
    (next: TideSpeed) => {
      const head = playheadAt(elapsedRef.current, count, speed, pack.playMs);
      elapsedRef.current = count <= 1 ? 0 : (head / (count - 1)) * (pack.playMs / next);
      setSpeed(next);
    },
    [count, speed, pack.playMs],
  );


  // ---------- keyboard ----------
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      if (event.key === ' ' || event.key === 'k') {
        event.preventDefault();
        if (playing) stop();
        else play(false);
      } else if (event.key === 'ArrowRight' && !(target instanceof SVGElement)) {
        event.preventDefault();
        step(1);
      } else if (event.key === 'ArrowLeft' && !(target instanceof SVGElement)) {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'r' || event.key === 'R') {
        play(true);
      } else if (event.key === 'Escape') {
        stop();
        setProof(null);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [playing, play, stop, step]);

  // ---------- the sea: lots and ripples on their own sessions ----------

  const lots = session?.lots ?? [];
  // WS2's layout gives an empty book a short scene; drop it so its line sits where a full book's line sits
  const emptyShift = useMemo(() => {
    const box = { width: seaWidth, height: seaHeight };
    const probe = pack.sessions.find((item) => item.lots.length > 0)?.lots.slice(0, 1) ?? [];
    if (probe.length === 0) return 0;
    return Math.max(0, layoutOf(probe, box).lineY - layoutOf([], box).lineY);
  }, [pack.sessions, seaWidth, seaHeight]);

  useEffect(() => {
    const previous = shownRef.current;
    shownRef.current = index;
    if (!playing || index <= previous) return;
    statsRef.current.sessionsShown += index - previous;
    const handle = handleRef.current;
    const born = handle?.now() ?? 0;
    let fresh = 0;
    for (let at = previous + 1; at <= index; at += 1) {
      const here = pack.sessions[at];
      const before = pack.sessions[at - 1];
      if (here === undefined) continue;
      const prior = layoutOf(before?.lots ?? [], { width: seaWidth, height: seaHeight });
      for (const close of here.closes) {
        const slot = prior.slots.find((item) => item.symbol === close.symbol);
        const x = slot?.x ?? seaWidth / 2;
        ripplesRef.current.push({ x, born, sign: close.pnl >= 0 ? 1 : -1, size: close.size });
        fresh += 1;
      }
    }
    if (fresh === 0) return;
    ripplesRef.current = ripplesRef.current.filter((ripple) => born - ripple.born < RIPPLE_MS / 1000).slice(-32);
    handle?.setRipples(ripplesRef.current);
  }, [index, playing, pack.sessions, seaWidth, seaHeight]);

  // labels for the rings: the closes of the sessions played in the last 1.6 s, derived, never stored in state
  const labels = useMemo(() => {
    if (!playing) return [];
    const perSession = pack.playMs / speed / Math.max(1, count - 1);
    const span = Math.max(1, Math.ceil(RIPPLE_MS / perSession));
    const out: Label[] = [];
    for (let at = Math.max(1, index - span + 1); at <= index; at += 1) {
      const here = pack.sessions[at];
      if (here === undefined || here.closes.length === 0) continue;
      const prior = layoutOf(pack.sessions[at - 1]?.lots ?? [], { width: seaWidth, height: seaHeight });
      for (const close of here.closes) {
        const slot = prior.slots.find((item) => item.symbol === close.symbol);
        out.push({ key: close.id, x: slot?.x ?? seaWidth / 2, symbol: close.symbol, pnl: close.pnl });
      }
    }
    return out.slice(-6);
  }, [playing, index, pack.sessions, pack.playMs, speed, count, seaWidth, seaHeight]);

  // the sea surges once when the Tide starts (renderer's own u_tide), then settles to true heights
  useEffect(() => {
    if (!rising) return;
    const handle = handleRef.current;
    if (handle === null) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const unit = Math.min(1, (now - start) / RISE_MS);
      handle.setTide(Math.sin(unit * Math.PI) * 0.42);
      if (unit < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      handle.setTide(0);
    };
  }, [rising]);

  // ---------- figures ----------

  const first = pack.sessions[0];
  const sinceStart = session?.nav != null && first?.nav != null && first.nav !== 0 ? session.nav / first.nav - 1 : null;
  const spy = sameDates(pack, index);
  const isPeak = pack.peak !== null && pack.peak.index === index;
  const navText = session?.nav == null ? null : money(session.nav);
  const voice = session?.voice ?? null;

  const navProof = () => {
    if (session === undefined) return;
    setProof(
      proofOf(
        'NAV · ' + session.date,
        { value: session.nav, source: session.ref.table, row_id: session.ref.row_id, field: 'nav', observed_at: session.ref.observed_at, writer: null, missing_reason: session.nav === null ? 'not_stored' : null },
        navText ?? undefined,
      ),
    );
  };

  const voiceProof = (line: TideVoice) =>
    setProof(proofOf('Voice · ' + line.ref.table, { value: line.full, source: line.ref.table, row_id: line.ref.row_id, field: line.ref.column, observed_at: line.ref.observed_at, writer: null, missing_reason: null }, line.full));

  const pullDown = {
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      if (playing) {
        stop();
        return;
      }
      pullRef.current = { y: event.clientY, id: event.pointerId };
    },
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
      const pull = pullRef.current;
      if (pull === null || pull.id !== event.pointerId) return;
      const dy = event.clientY - pull.y;
      seaRef.current?.style.setProperty('--pull', String(Math.max(0, Math.min(1, dy / PULL_PX))));
      if (dy > PULL_PX) {
        pullRef.current = null;
        seaRef.current?.style.setProperty('--pull', '0');
        play(true);
      }
    },
    onPointerUp: () => {
      pullRef.current = null;
      seaRef.current?.style.setProperty('--pull', '0');
    },
    onPointerCancel: () => {
      pullRef.current = null;
      seaRef.current?.style.setProperty('--pull', '0');
    },
  };

  const status = playing ? 'playing' : landing ? 'landed' : 'paused';
  const counter = String(index + 1).padStart(2, '0') + ' / ' + count;
  const lots8 = lots.length;

  const transport = (
    <div className="tide-transport" data-region="transport">
      <button
        type="button"
        className="tide-play"
        aria-label={playing ? 'Pause' : landing ? 'Replay from the first stored session' : 'Play'}
        data-state={playing ? 'playing' : 'paused'}
        onClick={() => (playing ? stop() : play(landing))}
        disabled={reduced && !playing && false}
      >
        <span aria-hidden="true" className={playing ? 'tide-ico-pause' : 'tide-ico-play'} />
      </button>
      <button type="button" className="tide-step" aria-label="Previous session" onClick={() => step(-1)}>
        <span aria-hidden="true">‹</span>
      </button>
      <button type="button" className="tide-step" aria-label="Next session" onClick={() => step(1)}>
        <span aria-hidden="true">›</span>
      </button>
      <div className="tide-speeds" role="group" aria-label="Speed">
        {TIDE_SPEEDS.map((value) => (
          <button key={value} type="button" aria-pressed={speed === value} onClick={() => changeSpeed(value)}>
            {value}×
          </button>
        ))}
      </div>
      <span className="tide-counter" aria-live="off">
        {reduced ? 'still · step by session' : (pack.playMs / speed / 1000).toFixed(0) + ' s'}
      </span>
    </div>
  );

  const voiceBlock = (
    <section className="tide-voice" aria-label="The agent's stored words" aria-live="polite" data-region="voice">
      {voice === null ? (
        <p className="tide-voice-none">
          <span className="v2-hatch-label">no signal</span> no stored words yet
        </p>
      ) : (
        <button type="button" key={voice.id} className="tide-voice-line" data-held={voice.held ? 'true' : 'false'} onClick={() => voiceProof(voice)} title={voice.clipped ? voice.full : undefined}>
          <span className="tide-voice-text">
            <span className="tide-voice-glyph" aria-hidden="true">{glyphOf(voice.kind)}</span>
            {voice.text}
          </span>
          <span className="tide-voice-meta">
            {voice.held ? 'earlier · ' : ''}
            {voice.kind ?? 'note'} · {pacific(voice.at)} · {voice.ref.table} {voice.ref.row_id.length > 12 ? voice.ref.row_id.slice(0, 8) : voice.ref.row_id}
          </span>
        </button>
      )}
    </section>
  );

  const landingCard = (
    <section className="tide-landing" aria-label="Where the book stands" data-region="landing">
      <div className="tide-kicker-row">
        <p className="tide-kicker">Landed · {session === undefined ? 'no signal' : sessionDay(session.date)}</p>
        <button type="button" className="tide-replay" onClick={() => play(true)}>
          {reduced ? 'Step from Day One' : played ? 'Replay' : 'Replay from Day One'}
          <span aria-hidden="true">{reduced ? '' : ' · 45 s'}</span>
        </button>
      </div>
      <dl className="tide-totals">
        <div>
          <dt>Since {first === undefined ? 'start' : sessionDay(first.date)}</dt>
          <dd>{dayOne.vsStartPct.value === null ? <Hatch /> : signedPct(dayOne.vsStartPct.value)}</dd>
          <dd className="tide-sub">
            {first?.nav == null ? 'no signal' : money(first.nav)} → {dayOne.nav.value === null ? 'no signal' : money(dayOne.nav.value)}
          </dd>
        </div>
        <div>
          <dt>High water</dt>
          <dd className="tide-gold">{dayOne.peak.value === null ? <Hatch /> : money(dayOne.peak.value)}</dd>
          <dd className="tide-sub">
            {dayOne.peakSession === null ? 'no signal' : sessionDay(dayOne.peakSession)} · {dayOne.fromPeakPct.value === null ? 'no signal' : signedPoints(dayOne.fromPeakPct.value)}
          </dd>
        </div>
        <div>
          <dt>{dayOne.spy.label}</dt>
          <dd>SPY {dayOne.spy.spyReturn.value === null ? 'no signal' : signedPct(dayOne.spy.spyReturn.value)}</dd>
          <dd className="tide-sub">book {dayOne.spy.bookReturn.value === null ? 'no signal' : signedPct(dayOne.spy.bookReturn.value)}</dd>
        </div>
        <div>
          <dt>Closed</dt>
          <dd>{dayOne.trades.value === null ? <Hatch /> : dayOne.trades.value} trades</dd>
          <dd className="tide-sub">{dayOne.wins.value === null ? 'no signal' : dayOne.wins.value} won · {dayOne.hitRate.value === null ? 'no signal' : (dayOne.hitRate.value * 100).toFixed(1) + '%'}</dd>
        </div>
      </dl>
      {pack.letterSentence.value === null ? (
        <p className="tide-letter"><Hatch /> no stored letter</p>
      ) : (
        <blockquote className="tide-letter">
          <p>{pack.letterSentence.value}</p>
          <footer>
            QUANTANAMO · daily_letter · {pack.letterSentence.row_id?.replace('quantanamo:', '') ?? ''}
          </footer>
        </blockquote>
      )}
    </section>
  );

  return (
    <>
      <div
        className="tide-frame"
        data-tide-status={status}
        data-tide-index={index}
        data-tide-session={session?.date ?? ''}
        data-tide-count={count}
        data-tide-rising={rising ? 'true' : 'false'}
        data-reduced={reduced ? 'true' : 'false'}
      >
        <V2Nav here="tide" />
        <main className="tide-main">
          <header className="v2-identity tide-identity">
            <span>The Tide</span>
            <span className="v2-dot" aria-hidden="true" />
            <span>{steward}</span>
            {last4 === null ? null : (
              <>
                <span className="v2-dot" aria-hidden="true" />
                <span>{last4}</span>
              </>
            )}
            <span className="v2-identity-age tide-counter-top">
              session <b>{counter}</b>
            </span>
          </header>

          <div className="tide-date">
            <h1>{session === undefined ? 'no signal' : sessionLong(session.date)}</h1>
            {index === 0 ? (
              <span className="tide-chip">
                day one<span className="tide-chip-more"> · first stored session{dayOne.sinceLabel === null ? '' : ' · first snapshot ' + dayOne.sinceLabel}</span>
              </span>
            ) : null}
            {isPeak ? <span className="tide-chip tide-chip-gold">high water</span> : null}
            {missedDate === null ? null : <span className="tide-chip tide-chip-hatch">{missedDate}: no stored session</span>}
          </div>

          <div className="tide-nav-row">
            <button type="button" className="tide-nav" onClick={navProof} aria-label={'Net asset value ' + (navText ?? 'no signal')} data-region="nav">
              {navText === null ? <Hatch /> : <Odometer text={navText} className="tide-odo" still={reduced} />}
            </button>
            <p className="tide-figs" data-region="figures">
              <span>
                <b data-tone={sinceStart !== null && sinceStart < 0 ? 'loss' : 'gain'}>{sinceStart === null ? 'no signal' : signedPct(sinceStart)}</b> since {first === undefined ? 'start' : sessionDay(first.date)}
              </span>
              <span>
                <b data-tone={session?.fromPeakPct != null && session.fromPeakPct < 0 ? 'loss' : 'flat'}>{session?.fromPeakPct == null ? 'no signal' : signedPoints(session.fromPeakPct)}</b> from peak
              </span>
              <span className="tide-spy" data-lag={spy?.lag ? 'true' : 'false'} data-landing={landing ? 'true' : 'false'}>
                {spy === null ? (
                  <>SPY <span className="v2-hatch-label">no signal</span></>
                ) : (
                  <>
                    SPY <b>{signedPct(spy.spy)}</b> {spy.lag ? 'through ' + sessionDay(spy.through) : 'same dates'}
                  </>
                )}
              </span>
            </p>
          </div>

          <div
            ref={seaRef}
            className="tide-sea"
            data-region="sea"
            data-rising={rising ? 'true' : 'false'}
            {...pullDown}
          >
            <div className="tide-pull" aria-hidden="true" data-show={!playing && !reduced ? 'true' : 'false'}>
              <span className="tide-pull-grip" />
              <span>{landing ? 'pull the water down to replay from Day One' : 'pull down to play'}</span>
            </div>
            <div className="tide-sea-box" style={{ height: seaHeight }}>
            <div style={lots.length === 0 ? { transform: 'translateY(' + emptyShift + 'px)' } : undefined}>
            <Waterline
              key={wide ? 'desk' : 'phone'}
              ref={handleRef}
              lots={lots}
              height={seaHeight}
              initialWidth={seaWidth}
              still={reduced}
            />
            </div>
            </div>
            {lots8 === 0 ? <p className="tide-empty" style={{ top: emptyShift + 52 }}>no lots open · {session?.nav == null ? 'no signal' : money(session.nav) + ' in cash'}</p> : null}
            {labels.map((label) => (
              <span key={label.key} className="tide-ripple-label" data-sign={label.pnl >= 0 ? 'win' : 'loss'} style={{ left: label.x }}>
                {label.symbol} {signedMoney(label.pnl)}
              </span>
            ))}
          </div>

          <div ref={shoreRef} className="tide-shore-box" data-landing={landing ? 'true' : 'false'}>
            <div className="tide-shore-legend" aria-hidden="true">
              <span className="tide-key tide-key-nav">NAV</span>
              <span className="tide-key tide-key-hwm">high water</span>
              <span className="tide-key tide-key-ghost">SPY, same dates</span>
              <span className="tide-key tide-key-close">closed trade</span>
            </div>
            <Shore
              pack={pack}
              playhead={playhead}
              width={shoreWidth}
              height={shoreHeight}
              full={reduced || landing}
              onScrub={(head, done) => {
                stop();
                seek(done ? Math.round(head) : head);
              }}
              onStep={step}
            />
          </div>

          {wide ? null : landing ? landingCard : voiceBlock}
          {wide ? null : landing ? null : transport}
        </main>
        <aside className="tide-side">
          {wide ? (
            <>
              {voiceBlock}
              {landing ? landingCard : null}
              {transport}
              <p className="tide-keys">
                <kbd>Space</kbd> play · <kbd>←</kbd> <kbd>→</kbd> one session · <kbd>R</kbd> from Day One · drag the shore to scrub
              </p>
            </>
          ) : null}
        </aside>
      </div>
      {proof ? <TruthCard proof={proof} lightAge={null} onClose={() => setProof(null)} /> : null}
    </>
  );
}

function Hatch() {
  return <span className="v2-hatch-label">no signal</span>;
}
