'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';

import { spyRead } from '../../lib/desk-curve';
import { assembleLiveline } from '../../lib/desk-liveline';
import { bodiesAt, bookBreath, fieldBodies, fieldSparks, type FieldBody } from '../../lib/field-bodies';
import type { DeskPayload } from '../../lib/ledger-types';
import { ledgerAmount } from '../../lib/money-units';
import { isWebGL2Available } from '../../lib/steward-foil';
import { assembleStewardBooks, type BooksStewardSlug } from '../../lib/steward-books';
import { pnlClass } from './format';

const FieldCanvas = dynamic(
  () => import('./field-canvas').then((mod) => mod.FieldCanvas),
  { ssr: false },
);

type Focus = 'all' | BooksStewardSlug;

const FOCUS: readonly Focus[] = ['all', 'quantanamo', 'oddsborne', 'bandit'];
const REACH = 1.35;

export function FieldView({ desk, now }: { desk: DeskPayload; now: number | null }) {
  const books = useMemo(() => assembleStewardBooks(desk, now ?? Date.parse(desk.generated_at)), [desk, now]);
  const openedAt = useMemo(() => timesFor(desk, 'opened_at'), [desk]);
  const closedAt = useMemo(() => timesFor(desk, 'closed_at'), [desk]);
  const bodies = useMemo(() => fieldBodies(books.sections, openedAt, closedAt), [books.sections, closedAt, openedAt]);
  const line = useMemo(() => assembleLiveline(desk), [desk]);
  const start = useMemo(() => {
    const book = line.books.find((row) => row.id === 'quantanamo');
    const times = [...(book?.equity ?? []), ...(book?.pct ?? [])].map((point) => point.time);
    return times.length ? Math.min(...times) : null;
  }, [line]);
  const snaps = useMemo(
    () => [...(desk.snapshots ?? [])].sort((a, b) => a.observed_at.localeCompare(b.observed_at)),
    [desk.snapshots],
  );
  const [focus, setFocus] = useState<Focus>('quantanamo');
  const [scrub, setScrub] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [webgl, setWebgl] = useState(false);
  const latest = scrub === null || scrub >= snaps.length - 1;
  const frame = !latest && snaps[scrub ?? 0] ? snaps[scrub ?? 0] : null;
  const atMs = frame ? Date.parse(frame.observed_at) : null;
  const shown = bodiesAt(bodies, atMs, latest).filter((body) => focus === 'all' || body.steward === focus);
  const ghosts = latest
    ? bodies.filter((body) => body.life === 'closed' && (focus === 'all' || body.steward === focus))
    : [];
  const sparks = useMemo(
    () => (latest ? fieldSparks(shown, desk.fill_log ?? []) : []),
    [desk.fill_log, latest, shown],
  );
  const section = books.sections.find((row) => row.slug === focus);
  const navTarget = focus === 'quantanamo'
    ? (frame ? frame.total_value : desk.book.current_nav)
    : focus === 'all'
      ? null
      : section?.value ?? null;
  const navUnit = focus === 'bandit' ? 'SOL' as const : 'USD' as const;
  const navShown = useSpringNumber(navTarget, reduceMotion);
  const day = focus === 'quantanamo' && latest ? desk.book.day_pnl : null;
  const priorDelta = frame && scrub !== null && scrub > 0
    ? frame.total_value - snaps[scrub - 1].total_value
    : null;
  const spyNow = start === null
    ? { value: null as number | null, through: null as string | null }
    : spyRead(desk.benchmarks ?? [], start, latest || atMs === null ? Date.now() : atMs);
  const breath = focus === 'quantanamo' && latest ? bookBreath(day, desk.book.current_nav) : null;
  const picked = bodies.find((body) => body.id === selected) ?? null;
  const immersive = webgl && !reduceMotion;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    setWebgl(isWebGL2Available());
    return () => media.removeEventListener('change', sync);
  }, []);

  return (
    <div className="field" data-now={now ?? ''}>
      <h1 className="visually-hidden">Field</h1>
      <header className="field-number">
        <p className={`field-nav${breath !== null && !reduceMotion ? ' is-breathing' : ''}`} style={breath === null ? undefined : { animationDuration: `${Math.max(2.4, 6 - breath * 16)}s` }}>
          {focus === 'all'
            ? 'Books are not summed'
            : navShown === null
              ? 'NAV not in ledger'
              : ledgerAmount(navShown, navUnit)}
        </p>
        <p className="field-sub">
          <span className={pnlClass(latest ? day : priorDelta)}>
            {latest
              ? (day === null ? 'today not in ledger' : ledgerAmount(day, 'USD'))
              : (priorDelta === null ? 'no prior snapshot' : `vs prior snapshot ${ledgerAmount(priorDelta, 'USD')}`)}
          </span>
          <span className={spyNow.value === null ? '' : pnlClass(spyNow.value)}>
            {spyNow.value === null
              ? (spyNow.through ? `SPY closes stop at ${spyNow.through}` : 'SPY not in ledger')
              : `SPY ${spyNow.value > 0 ? '+' : ''}${spyNow.value.toFixed(2)}%`}
          </span>
        </p>
      </header>
      <div className="field-focus" role="tablist" aria-label="Systems">
        {FOCUS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={focus === id}
            className={focus === id ? 'on' : ''}
            onClick={() => { setFocus(id); setSelected(null); }}
          >
            {id === 'all' ? 'All' : id === 'quantanamo' ? 'Quantanamo' : id === 'oddsborne' ? 'Oddsborne' : 'Bandit'}
          </button>
        ))}
      </div>
      <FieldStage
        bodies={shown}
        ghosts={ghosts}
        sparks={sparks}
        cashRatio={desk.book.cash !== null && desk.book.current_nav !== null && desk.book.current_nav > 0
          ? desk.book.cash / desk.book.current_nav
          : null}
        breath={breath}
        immersive={immersive}
        selected={selected}
        onPick={setSelected}
      />
      <label className="field-scrub">
        <span>{latest ? 'Now' : frame?.observed_at.slice(0, 10)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(snaps.length - 1, 0)}
          value={scrub ?? Math.max(snaps.length - 1, 0)}
          disabled={snaps.length < 2}
          onChange={(event) => setScrub(Number(event.target.value))}
        />
      </label>
      {picked ? (
        <aside className="field-glass" aria-label={picked.name}>
          <button type="button" onClick={() => setSelected(null)}>Close</button>
          <h2>{picked.name}</h2>
          <p>{picked.why || 'No thesis sentence in the ledger.'}</p>
          <dl>
            <div><dt>Entry</dt><dd>{picked.entry === null ? 'not in ledger' : priceText(picked.entry, picked.unit)}</dd></div>
            <div><dt>Mark</dt><dd>{picked.mark === null ? 'not in ledger' : priceText(picked.mark, picked.unit)}</dd></div>
            <div><dt>Line</dt><dd>{picked.line === null ? 'not in ledger' : priceText(picked.line, picked.unit)}</dd></div>
            <div><dt>P/L</dt><dd className={pnlClass(picked.pnl)}>{picked.pnl === null ? 'not in ledger' : priceText(picked.pnl, picked.unit)}</dd></div>
            <div><dt>Day move</dt><dd>not stored on this lot</dd></div>
            <div><dt>Ratchet</dt><dd>not in ledger</dd></div>
            <div><dt>Fill path</dt><dd>{sparks.some((spark) => spark.id === picked.id) ? 'stored fills' : 'not in ledger'}</dd></div>
          </dl>
          {!latest ? <p>This frame has no stored mark. Distance is not shown.</p> : null}
        </aside>
      ) : null}
      <p className="field-note">
        Distance from the center is room above the stop. The ring is the line.
        {breath === null ? ' The ring is still; today is not in the ledger.' : ' The ring breathes with the book’s day P/L, not each name.'}
        {' '}Cash {desk.book.cash === null ? 'is not in the ledger' : 'sits in the inner ring'}.
        {immersive ? ' Drag to orbit. Pinch to zoom.' : ' Flat view: motion is reduced or WebGL is missing.'}
      </p>
    </div>
  );
}

function FieldStage({
  bodies,
  ghosts,
  sparks,
  cashRatio,
  breath,
  immersive,
  selected,
  onPick,
}: {
  bodies: readonly FieldBody[];
  ghosts: readonly FieldBody[];
  sparks: readonly { id: string; radius: number; angle: number }[];
  cashRatio: number | null;
  breath: number | null;
  immersive: boolean;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  if (!immersive) {
    return (
      <div className="field-stage">
        <FieldFlat bodies={bodies} ghosts={ghosts} selected={selected} onPick={onPick} />
        <div className="field-labels">
          {bodies.map((body) => (
            <button
              key={body.id}
              type="button"
              className={`field-label${selected === body.id ? ' on' : ''}`}
              style={place(body)}
              onClick={() => onPick(body.id)}
            >
              {body.name}
              {body.kind === 'unmarked' ? ' · no line' : body.kind === 'near' ? ' · near the line' : body.kind === 'through' ? ' · through the line' : ''}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="field-stage">
      <FieldCanvas
        bodies={bodies}
        ghosts={ghosts}
        sparks={sparks}
        cashRatio={cashRatio}
        breath={breath}
        selected={selected}
        onPick={onPick}
      />
    </div>
  );
}

function useSpringNumber(target: number | null, snap: boolean): number | null {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  const targetRef = useRef(target);
  targetRef.current = target;
  useEffect(() => {
    if (snap) {
      shownRef.current = target;
      setShown(target);
      return undefined;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, (nowMs - last) / 1000);
      last = nowMs;
      const goal = targetRef.current;
      const current = shownRef.current;
      if (goal === null || current === null || Math.abs(goal - current) < Math.max(0.05, Math.abs(goal) * 0.0005)) {
        if (current !== goal) {
          shownRef.current = goal;
          setShown(goal);
        }
        return;
      }
      shownRef.current = current + (goal - current) * (1 - Math.exp(-8 * dt));
      setShown(shownRef.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [snap, target]);
  return shown;
}

function timesFor(desk: DeskPayload, key: 'opened_at' | 'closed_at'): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of desk.positions ?? []) {
    const value = row[key];
    if (value) map.set(row.symbol, value);
  }
  return map;
}

function priceText(value: number, unit: FieldBody['unit']): string {
  if (unit === 'SOL') return `${value.toFixed(4)} SOL`;
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function place(body: FieldBody): { left: string; top: string } {
  return {
    left: `${50 + Math.sin(body.angle) * (body.radius / REACH) * 50}%`,
    top: `${50 + Math.cos(body.angle) * (body.radius / REACH) * 50}%`,
  };
}

function FieldFlat({
  bodies,
  ghosts,
  selected,
  onPick,
}: {
  bodies: readonly FieldBody[];
  ghosts: readonly FieldBody[];
  selected: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div className="field-flat" aria-hidden="true">
      <i className="field-horizon" />
      {[...bodies, ...ghosts].map((body) => (
        <i
          key={body.id}
          className={`is-${body.hue}${body.life === 'closed' ? ' is-ghost' : ''}${selected === body.id ? ' on' : ''}`}
          style={{
            ...place(body),
            width: `${10 + body.size * 18}px`,
            height: `${10 + body.size * 18}px`,
          }}
          onClick={() => onPick(body.id)}
        />
      ))}
    </div>
  );
}
