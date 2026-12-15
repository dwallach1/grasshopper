'use client';

import { useEffect, useRef, useState } from 'react';

import {
  createPlayback,
  finalFrame,
  PLAY_SPEEDS,
  type PlaybackController,
  type PlaySpeed,
  type Timeline,
  type TransportState,
} from '../../../lib/chronoscope';
import { hapticPlatform, senseDesk } from '../../../lib/sense';
import { signedPctPoints, sparkline, usd } from './format';
import type { Proof } from './model';
import { Num } from './num';

export function ChronoscopePane({ timeline }: { timeline: Timeline | null }) {
  const playback = useRef<PlaybackController | null>(null);
  const [transport, setTransport] = useState<TransportState | null>(null);

  useEffect(() => {
    if (!timeline || timeline.events.length === 0) {
      playback.current = null;
      const clear = window.setTimeout(() => setTransport(null), 0);
      return () => window.clearTimeout(clear);
    }
    const controller = createPlayback(timeline);
    const today = timeline.today_index;
    if (today >= 0) controller.seekToIndex(today);
    playback.current = controller;
    const paint = window.setTimeout(() => setTransport(controller.getState()), 0);
    return () => window.clearTimeout(paint);
  }, [timeline]);

  useEffect(() => {
    const controller = playback.current;
    if (!controller || transport?.status !== 'playing') return;
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const next = controller.tick(now - last);
      last = now;
      const sense = senseDesk();
      if (sense && next.detents.length > 0) {
        for (const id of next.detents) sense.feel('scrub-detent', feelPlatform(), false, id);
      }
      setTransport(next);
      if (next.status === 'playing') frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [transport?.status, transport?.speed]);

  if (!timeline || !transport) {
    return (
      <section className="chrono">
        <h2 className="pane-title">Chronoscope</h2>
        <p className="voice">Replay not stored.</p>
      </section>
    );
  }

  const landed = transport.index === timeline.events.length - 1 && transport.status === 'paused';
  const today = finalFrame(timeline);
  const spyPoints = sparkline(timeline.spy.filter((row) => row.at_ms <= transport.event.at_ms).map((row) => row.close.value));
  const navProof = tracedProof('NAV', transport.nav?.value ?? null, transport.nav?.ref.table ?? null, transport.nav?.ref.row_id ?? null, transport.nav?.ref.observed_at ?? null, 'usd');
  const spyProof = tracedProof('SPY', transport.spy?.value ?? null, transport.spy?.ref.table ?? 'benchmark_closes', transport.spy?.ref.row_id ?? null, transport.spy?.ref.observed_at ?? null, 'usd');

  return (
    <section className="chrono">
      <h2 className="pane-title">Chronoscope</h2>
      <div className="chrono-figures">
        <p><span className="meta">Book</span><br /><Num proof={navProof} /></p>
        <p className="ghost">
          <span className="meta">SPY ghost</span><br />
          <Num proof={spyProof} />
          {spyPoints ? (
            <svg className="spark" viewBox="0 0 64 16" aria-hidden="true"><polyline points={spyPoints} /></svg>
          ) : null}
        </p>
      </div>
      {transport.voice ? <p className="voice-line">{transport.voice.text}</p> : <p className="meta">No narration stored at this print.</p>}
      <div className="transport">
        <button type="button" onClick={() => setTransport(transport.status === 'playing' ? playback.current?.pause() ?? transport : playback.current?.play() ?? transport)}>
          {transport.status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={() => setTransport(playback.current?.setSpeed(nextSpeed(transport.speed)) ?? transport)}>
          {String(transport.speed)}×
        </button>
        {today ? (
          <button type="button" onClick={() => setTransport(playback.current?.seekToIndex(timeline.today_index) ?? transport)}>
            Today
          </button>
        ) : null}
      </div>
      <label className="scrub">
        <span className="meta">{transport.playhead_session || transport.event.session_date} · {String(transport.index + 1)} / {String(transport.count)}</span>
        <input
          type="range"
          min="0"
          max="1000"
          value={String(Math.round(transport.unit * 1000))}
          aria-label="Scrub the stored history"
          onChange={(event) => {
            const next = playback.current?.scrub(Number(event.target.value) / 1000);
            if (next) {
              const sense = senseDesk();
              if (sense && next.detents.length > 0) {
                for (const id of next.detents) sense.feel('scrub-detent', feelPlatform(), false, id);
              }
              setTransport(next);
            }
          }}
        />
      </label>
      <div className="milestones">
        {timeline.milestones.map((milestone) => (
          <button key={milestone.kind} type="button" onClick={() => {
            const found = playback.current?.seekToEvent(milestone.event_id);
            if (found?.found) setTransport(found.state);
          }}>
            {milestoneLabel(milestone.kind)}
          </button>
        ))}
      </div>
      {landed ? <p className="meta">Landed on the latest stored print.</p> : null}
      {transport.book_gap ? <p className="meta">Book gap {transport.book_gap}</p> : null}
      {transport.spy_gap ? <p className="meta">SPY gap {transport.spy_gap}</p> : null}
      <ul className="stream">
        {transport.lots.map((lot) => (
          <li key={lot.episode_id}>
            <span className="glyph">{lot.mark_gap ? '✕' : '○'}</span>
            <p>
              {lot.symbol ?? 'Unnamed'}
              {' '}
              {lot.day_change_pct ? signedPctPoints(lot.day_change_pct.value, 2) : 'day not stored'}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function tracedProof(
  label: string,
  value: number | null,
  table: string | null,
  row: string | null,
  asOf: string | null,
  format: 'usd',
): Proof {
  void format;
  return {
    label,
    valueText: value === null ? 'NO SIGNAL' : usd(value),
    table,
    row,
    asOf,
    missing: value === null ? 'not_stored' : null,
  };
}

function feelPlatform() {
  return hapticPlatform(navigator.userAgent, navigator.maxTouchPoints);
}

function nextSpeed(speed: PlaySpeed): PlaySpeed {
  const index = PLAY_SPEEDS.indexOf(speed);
  return PLAY_SPEEDS[(index + 1) % PLAY_SPEEDS.length] ?? 1;
}

function milestoneLabel(kind: string): string {
  switch (kind) {
    case 'first_trade': return 'First trade';
    case 'high_water': return 'High water';
    case 'max_drawdown': return 'Max drawdown';
    case 'best_trade': return 'Best';
    case 'worst_trade': return 'Worst';
    default: return kind;
  }
}
