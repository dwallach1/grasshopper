'use client';

/**
 * OrreryScene
 *
 * Mountable sky for WS4. This component does not fetch and does not invent
 * numbers. Pass today's desk bundle. Pass `extras` when the newer feeds
 * (lot daily marks, narration, passes, and the rest of the bible's data list)
 * are on the bundle. A null feed renders as NO SIGNAL.
 *
 * Props
 * - desk: DeskPayload. Required.
 * - extras: OrreryExtras | null. Omit or pass emptyOrreryExtras() until WS1 lands.
 * - renderer: 'webgl2' (default), 'webgpu' (explicit flag only), or 'flat'.
 * - level / onLevelChange: six-step ladder. Omit `level` and the scene owns it.
 * - selectedId / onSelect: fly the camera to that lot. Null clears the fly-in.
 * - view / onViewChange: 'sky' | 'mind' | 'compare'.
 * - showGhosts: draw pass planets. If the pass feed is absent, the scene says
 *   NO SIGNAL instead of an empty sky.
 * - reducedMotion: force the static path. Omit to follow the OS setting.
 * - nowMs: clock for held days and earnings moons. Omit to use desk.generated_at.
 * - className: the scene fills the parent. The parent sets the height.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';

import type { DeskPayload } from '../../../lib/ledger-types';
import {
  clampDistance,
  distanceAfterPinch,
  distanceAfterWheel,
  distanceForLevel,
  emptyOrreryExtras,
  isDoubleTap,
  ladderIndex,
  levelForDistance,
  pinchScale,
  readGesture,
  readOrrery,
  renderTier,
  stepLevel,
  type LadderLevel,
  type OrreryExtras,
  type OrreryRenderer,
  type OrreryView,
} from '../../../lib/orrery';
import { isWebGL2Available } from '../../../lib/steward-foil';

import { FlatScene } from './flat-scene';
import { focusSteward, sceneLabels } from './labels';
import './orrery.css';
import { SceneReadout } from './readout';
import { WebGLSky } from './webgl-scene';

export type OrrerySceneProps = {
  desk: DeskPayload;
  extras?: OrreryExtras | null;
  renderer?: OrreryRenderer;
  level?: LadderLevel;
  defaultLevel?: LadderLevel;
  onLevelChange?: (level: LadderLevel) => void;
  selectedId?: string | null;
  defaultSelectedId?: string | null;
  onSelect?: (id: string | null) => void;
  view?: OrreryView;
  defaultView?: OrreryView;
  onViewChange?: (view: OrreryView) => void;
  showGhosts?: boolean;
  reducedMotion?: boolean;
  nowMs?: number | null;
  className?: string;
};

type PointerSample = { x: number; y: number };

export function OrreryScene({
  desk,
  extras = null,
  renderer = 'webgl2',
  level,
  defaultLevel = 'galaxy',
  onLevelChange,
  selectedId,
  defaultSelectedId = null,
  onSelect,
  view,
  defaultView = 'sky',
  onViewChange,
  showGhosts = false,
  reducedMotion,
  nowMs = null,
  className,
}: OrrerySceneProps) {
  const clock = nowMs ?? Date.parse(desk.generated_at);
  const world = useMemo(
    () => readOrrery(desk, extras ?? emptyOrreryExtras(), clock),
    [clock, desk, extras],
  );
  const [freeDistance, setFreeDistance] = useState(() => distanceForLevel(defaultLevel));
  const [azimuth, setAzimuth] = useState(0.42);
  const [polar, setPolar] = useState(1.02);
  const [ownLevel, setOwnLevel] = useState<LadderLevel>(defaultLevel);
  const [ownSelected, setOwnSelected] = useState<string | null>(defaultSelectedId);
  const [ownView, setOwnView] = useState<OrreryView>(view ?? defaultView);
  const [engine, setEngine] = useState<'pending' | 'webgl' | 'flat'>('pending');
  const [sensedMotion, setSensedMotion] = useState(false);
  const [regressed, setRegressed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, PointerSample>());
  const gesture = useRef({ dx: 0, dy: 0, span: 0, startSpan: 0 });
  const lastTap = useRef(0);
  const activeLevel = level ?? ownLevel;
  const distance = level === undefined ? freeDistance : distanceForLevel(level);
  const activeSelected = selectedId === undefined ? ownSelected : selectedId;
  const activeView = view ?? ownView;
  const reduced = reducedMotion ?? sensedMotion;
  const focus = focusSteward(world, activeLevel, activeSelected);
  const labels = activeView === 'sky' ? sceneLabels(world, activeLevel, focus, activeSelected) : [];
  const tier = renderTier(renderer, engine !== 'flat', reduced, regressed);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setSensedMotion(media.matches);
      setEngine(renderer !== 'flat' && isWebGL2Available() ? 'webgl' : 'flat');
    };
    media.addEventListener('change', sync);
    sync();
    return () => media.removeEventListener('change', sync);
  }, [renderer]);

  function publishLevel(nextDistance: number) {
    const clamped = clampDistance(nextDistance);
    const next = levelForDistance(clamped);
    if (level === undefined) {
      setFreeDistance(clamped);
      if (next !== activeLevel) setOwnLevel(next);
    }
    if (next !== activeLevel) onLevelChange?.(next);
  }

  function publishSelect(id: string | null) {
    if (selectedId === undefined) setOwnSelected(id);
    onSelect?.(id);
    if (!id) return;
    if (ladderIndex(activeLevel) < ladderIndex('planet')) publishLevel(distanceForLevel('planet'));
  }

  function publishView(next: OrreryView) {
    if (view === undefined) setOwnView(next);
    onViewChange?.(next);
  }

  function goHome() {
    publishSelect(null);
    publishLevel(distanceForLevel('galaxy'));
    publishView('sky');
    setAzimuth(0.42);
    setPolar(1.02);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current = { dx: 0, dy: 0, span: spanOf(pointers.current), startSpan: spanOf(pointers.current) };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current.dx += dx;
    gesture.current.dy += dy;
    gesture.current.span = spanOf(pointers.current);
    const reading = readGesture(
      pointers.current.size,
      gesture.current.dx,
      gesture.current.dy,
      gesture.current.span,
      gesture.current.startSpan,
    );
    if (reading.kind === 'orbit' && pointers.current.size === 1) {
      setAzimuth((value) => value - dx * 0.005);
      setPolar((value) => Math.min(1.35, Math.max(0.35, value + dy * 0.004)));
    }
    if (reading.kind === 'pinch') {
      const scale = pinchScale(gesture.current.startSpan, gesture.current.span);
      if (scale !== null) publishLevel(distanceAfterPinch(distance, scale));
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    const moved = Math.hypot(gesture.current.dx, gesture.current.dy);
    const reading = readGesture(1, gesture.current.dx, gesture.current.dy, 0, 0);
    if (reading.kind === 'back' && ladderIndex(activeLevel) >= ladderIndex('planet')) {
      const next = stepLevel(activeLevel, -1);
      publishLevel(distanceForLevel(next));
      if (next === 'system' || next === 'galaxy') publishSelect(null);
    }
    if (reading.kind === 'compare') publishView(activeView === 'compare' ? 'sky' : 'compare');
    if (pointers.current.size === 0 && isDoubleTap(performance.now() - lastTap.current, moved)) goHome();
    if (moved < 12) lastTap.current = performance.now();
    gesture.current = { dx: 0, dy: 0, span: 0, startSpan: 0 };
  }

  function onWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    publishLevel(distanceAfterWheel(distance, event.deltaY));
  }

  return (
    <div
      ref={root}
      className={className ? `orrery-scene ${className}` : 'orrery-scene'}
      data-orrery-level={activeLevel}
      data-orrery-view={activeView}
      data-orrery-renderer={engine === 'flat' || renderer === 'flat' ? 'flat' : renderer}
      data-orrery-tier={tier}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onWheel={onWheel}
    >
      {engine === 'webgl' && renderer !== 'flat' ? (
        <WebGLSky
          world={world}
          level={activeLevel}
          distance={distance}
          azimuth={azimuth}
          polar={polar}
          focus={focus}
          selectedId={activeSelected}
          view={activeView}
          showGhosts={showGhosts}
          reduced={reduced}
          tier={tier}
          renderer={renderer}
          labels={labels}
          onSelect={publishSelect}
          onRegress={setRegressed}
          onFlat={() => setEngine('flat')}
        />
      ) : (
        <FlatScene world={world} showGhosts={showGhosts} selectedId={activeSelected} onSelect={publishSelect} />
      )}
      <SceneReadout
        world={world}
        level={activeLevel}
        selectedId={activeSelected}
        showGhosts={showGhosts}
        onClose={() => publishSelect(null)}
      />
    </div>
  );
}

function spanOf(points: ReadonlyMap<number, PointerSample>): number {
  const rows = [...points.values()];
  const first = rows[0];
  const second = rows[1];
  if (!first || !second) return 0;
  return Math.hypot(first.x - second.x, first.y - second.y);
}
