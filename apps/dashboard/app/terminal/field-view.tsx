'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AmbientLight,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PointLight,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  WebGLRenderer,
} from 'three';

import { rebaseSpy } from '../../lib/desk-curve';
import { assembleLiveline } from '../../lib/desk-liveline';
import { bodiesAt, fieldBodies, type FieldBody } from '../../lib/field-bodies';
import type { DeskPayload } from '../../lib/ledger-types';
import { ledgerAmount } from '../../lib/money-units';
import { isWebGL2Available } from '../../lib/steward-foil';
import { assembleStewardBooks, type BooksStewardSlug } from '../../lib/steward-books';
import { pnlClass } from './format';

type Focus = 'all' | BooksStewardSlug;

const FOCUS: readonly Focus[] = ['all', 'quantanamo', 'oddsborne', 'bandit'];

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
  const spy = useMemo(
    () => (start === null ? [] : rebaseSpy(desk.benchmarks ?? [], start)),
    [desk.benchmarks, start],
  );
  const snaps = useMemo(() => [...(desk.snapshots ?? [])].sort((a, b) => a.observed_at.localeCompare(b.observed_at)), [desk.snapshots]);
  const [focus, setFocus] = useState<Focus>('quantanamo');
  const [scrub, setScrub] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const latest = scrub === null || scrub >= snaps.length - 1;
  const atMs = !latest && snaps[scrub ?? 0] ? Date.parse(snaps[scrub ?? 0].observed_at) : null;
  const shown = bodiesAt(bodies, atMs, latest).filter((body) => focus === 'all' || body.steward === focus);
  const ghosts = latest
    ? bodies.filter((body) => body.life === 'closed' && (focus === 'all' || body.steward === focus))
    : [];
  const section = books.sections.find((row) => row.slug === focus);
  const nav = focus === 'quantanamo'
    ? desk.book.current_nav
    : focus === 'all'
      ? null
      : section?.value ?? null;
  const navUnit = focus === 'bandit' ? 'SOL' as const : 'USD' as const;
  const day = focus === 'quantanamo' ? desk.book.day_pnl : null;
  const spyNow = spy.length ? spy[spy.length - 1]?.value ?? null : null;
  const picked = bodies.find((body) => body.id === selected) ?? null;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  return (
    <div className="field" data-now={now ?? ''}>
      <h1 className="visually-hidden">Field</h1>
      <header className="field-number">
        <p className="field-nav">
          {focus === 'all'
            ? 'Books are not summed'
            : nav === null
              ? 'NAV not in ledger'
              : ledgerAmount(nav, navUnit)}
        </p>
        <p className="field-sub">
          <span className={pnlClass(day)}>
            {day === null ? 'today not in ledger' : ledgerAmount(day, 'USD')}
          </span>
          <span className={spyNow === null ? '' : pnlClass(spyNow)}>
            {spyNow === null ? 'SPY not in ledger' : `SPY ${spyNow > 0 ? '+' : ''}${spyNow.toFixed(2)}%`}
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
        cashRatio={desk.book.cash !== null && desk.book.current_nav !== null && desk.book.current_nav > 0
          ? desk.book.cash / desk.book.current_nav
          : null}
        reduceMotion={reduceMotion}
        selected={selected}
        onPick={setSelected}
      />
      <label className="field-scrub">
        <span>{latest ? 'Now' : snaps[scrub ?? 0]?.observed_at.slice(0, 10)}</span>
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
            <div><dt>Entry</dt><dd>{picked.entry === null ? 'not in ledger' : String(picked.entry)}</dd></div>
            <div><dt>Mark</dt><dd>{picked.mark === null ? 'not in ledger' : String(picked.mark)}</dd></div>
            <div><dt>Line</dt><dd>{picked.line === null ? 'not in ledger' : String(picked.line)}</dd></div>
            <div><dt>P/L</dt><dd className={pnlClass(picked.pnl)}>{picked.pnl === null ? 'not in ledger' : String(picked.pnl)}</dd></div>
            <div><dt>Ratchet</dt><dd>not in ledger</dd></div>
          </dl>
          {!latest ? <p>This frame has no stored mark. Distance is not shown.</p> : null}
        </aside>
      ) : null}
      <p className="field-note">Distance from the center is room above the stop. The ring is the line. Cash {desk.book.cash === null ? 'is not in the ledger' : 'sits in the inner ring'}.</p>
    </div>
  );
}

function timesFor(desk: DeskPayload, key: 'opened_at' | 'closed_at'): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of desk.positions ?? []) {
    const value = row[key];
    if (value) map.set(row.symbol, value);
  }
  return map;
}

const REACH = 1.35;

function place(body: FieldBody): { left: string; top: string } {
  return {
    left: `${50 + Math.sin(body.angle) * (body.radius / REACH) * 50}%`,
    top: `${50 + Math.cos(body.angle) * (body.radius / REACH) * 50}%`,
  };
}

function FieldStage({
  bodies,
  ghosts,
  cashRatio,
  reduceMotion,
  selected,
  onPick,
}: {
  bodies: readonly FieldBody[];
  ghosts: readonly FieldBody[];
  cashRatio: number | null;
  reduceMotion: boolean;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState(false);
  const bodiesRef = useRef(bodies);
  const ghostsRef = useRef(ghosts);
  const selectedRef = useRef(selected);
  const cashRef = useRef(cashRatio);
  bodiesRef.current = bodies;
  ghostsRef.current = ghosts;
  selectedRef.current = selected;
  cashRef.current = cashRatio;

  useEffect(() => {
    setWebgl(isWebGL2Available());
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !webgl) return undefined;
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
    camera.position.set(0, 8, 0);
    camera.lookAt(0, 0, 0);
    camera.up.set(0, 0, -1);
    scene.add(new AmbientLight(0x88a, 0.6));
    const key = new PointLight(0xffffff, 8, 12);
    key.position.set(2, 4, 1);
    scene.add(key);
    const horizon = new Mesh(
      new TorusGeometry(1, 0.008, 8, 96),
      new MeshStandardMaterial({ color: 0xe2b657, emissive: 0xe2b657, emissiveIntensity: 0.4, roughness: 0.4 }),
    );
    horizon.rotation.x = Math.PI / 2;
    scene.add(horizon);
    const cash = new Mesh(
      new TorusGeometry(0.2, 0.005, 8, 80),
      new MeshStandardMaterial({ color: 0x8ec8e8, emissive: 0x8ec8e8, emissiveIntensity: 0.25, roughness: 0.6 }),
    );
    cash.rotation.x = Math.PI / 2;
    cash.visible = false;
    scene.add(cash);
    const geom = new SphereGeometry(1, 18, 14);
    const meshes = new Map<string, Mesh>();
    let frame = 0;
    let stopped = false;
    const fit = () => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      const aspect = width / height;
      const span = REACH;
      camera.left = -span * aspect;
      camera.right = span * aspect;
      camera.top = span;
      camera.bottom = -span;
      camera.updateProjectionMatrix();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    const paint = (time: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(paint);
      const ratio = cashRef.current;
      cash.visible = ratio !== null && ratio > 0;
      if (ratio !== null && ratio > 0) cash.scale.setScalar(0.6 + Math.min(ratio, 1) * 1.4);
      const all = [...bodiesRef.current, ...ghostsRef.current];
      const seen = new Set<string>();
      for (const body of all) {
        seen.add(body.id);
        let mesh = meshes.get(body.id);
        if (!mesh) {
          mesh = new Mesh(geom, new MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }));
          scene.add(mesh);
          meshes.set(body.id, mesh);
        }
        const material = mesh.material as MeshStandardMaterial;
        const color = body.hue === 'up' ? 0x3ee08f : body.hue === 'down' ? 0xff6b57 : body.hue === 'flat' ? 0xe2b657 : 0x8b99a8;
        material.color.set(color);
        material.emissive.set(color);
        const breathe = reduceMotion || body.changePct === null ? 1 : 1 + Math.sin(time / 600) * Math.min(Math.abs(body.changePct) / 100, 0.15);
        const scale = (body.life === 'closed' ? 0.045 : 0.07) * body.size * breathe;
        mesh.scale.setScalar(scale);
        mesh.position.set(Math.sin(body.angle) * body.radius, body.life === 'closed' ? -0.02 : 0, Math.cos(body.angle) * body.radius);
        material.emissiveIntensity = body.id === selectedRef.current ? 1.4 : body.life === 'closed' ? 0.15 : 0.55;
        material.opacity = body.life === 'closed' ? 0.35 : 1;
        material.transparent = body.life === 'closed';
      }
      for (const [id, mesh] of meshes) {
        if (seen.has(id)) continue;
        scene.remove(mesh);
        meshes.delete(id);
      }
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(paint);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      geom.dispose();
      for (const mesh of meshes.values()) {
        (mesh.material as MeshStandardMaterial).dispose();
        scene.remove(mesh);
      }
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [reduceMotion, webgl]);

  return (
    <div className="field-stage" ref={hostRef}>
      {!webgl ? <FieldFlat bodies={bodies} ghosts={ghosts} selected={selected} onPick={onPick} /> : null}
      <div className="field-labels">
        {bodies.map((body) => (
          <button
            key={body.id}
            type="button"
            className={`field-label${body.life === 'closed' ? ' is-ghost' : ''}${selected === body.id ? ' on' : ''}`}
            style={place(body)}
            onClick={() => onPick(body.id)}
          >
            {body.name}
            {body.kind === 'unmarked' ? ' · no line' : body.kind === 'near' ? ' · near the line' : body.kind === 'through' && body.life === 'live' ? ' · through the line' : ''}
          </button>
        ))}
      </div>
    </div>
  );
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
      {[...bodies, ...ghosts].map((body) => (
        <i
          key={body.id}
          className={`is-${body.hue}${selected === body.id ? ' on' : ''}`}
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
