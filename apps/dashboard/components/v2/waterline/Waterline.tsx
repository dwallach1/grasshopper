'use client';

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';

import type { WaterlineInput } from '../../../lib/desk-v2/types';
import { drawWaterline2d } from '../../../lib/waterline/canvas2d';
import { layout as layoutOf, type WaterlineLayout } from '../../../lib/waterline/layout';
import { createWaterlineGl, type Ripple, type WaterlineGl } from '../../../lib/waterline/renderer';

import { A11yTable } from './A11yTable';
import { Labels } from './Labels';
import styles from './waterline.module.css';

export type WaterlineHandle = {
  /** 0 home → 1 full Tide (WS5). */
  setTide(value: number): void;
  /** Closed-trade rings for the Tide (WS5). born is on the renderer clock, see now(). */
  setRipples(ripples: readonly Ripple[]): void;
  /** Renderer clock in seconds. */
  now(): number;
};

export type WaterlineRenderer = 'auto' | 'webgl' | 'canvas';

export type WaterlineProps = {
  readonly lots: WaterlineInput;
  /** Total height in CSS px, label grid included. */
  readonly height?: number;
  /** Width used for the first server render, before the box is measured. */
  readonly initialWidth?: number;
  readonly renderer?: WaterlineRenderer;
  /** Draw one still frame and never animate (screenshots, reduced data). */
  readonly still?: boolean;
  readonly onSelect?: (symbol: string) => void;
  readonly className?: string;
  readonly ref?: Ref<WaterlineHandle>;
};

const IDLE_STOP_MS = 20_000;
/** Focus ring around the tip bead (bible §10: 2px lumen ring on the filament and its label). */
const FOCUS_RING = 18;
const FRAME_MS = 1000 / 30;

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function Waterline({
  lots,
  height = 340,
  initialWidth = 393,
  renderer = 'auto',
  still = false,
  onSelect,
  className,
  ref,
}: WaterlineProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRef = useRef<WaterlineGl | null>(null);
  const tideRef = useRef(0);
  const clockRef = useRef(0);
  const kickRef = useRef<() => void>(() => undefined);
  const [width, setWidth] = useState(initialWidth);
  const [mode, setMode] = useState<'pending' | 'webgl' | 'canvas'>('pending');
  const [focus, setFocus] = useState<number | null>(null);
  const [gamut, setGamut] = useState<'p3' | 'srgb'>('srgb');

  const model: WaterlineLayout = useMemo(() => layoutOf(lots, { width, height }), [lots, width, height]);
  const modelRef = useRef(model);
  useEffect(() => {
    modelRef.current = model;
  }, [model]);

  useImperativeHandle(
    ref,
    () => ({
      setTide(value: number) {
        tideRef.current = Math.min(1, Math.max(0, value));
        kickRef.current();
      },
      setRipples(ripples: readonly Ripple[]) {
        glRef.current?.setRipples(ripples);
        kickRef.current();
      },
      now() {
        return clockRef.current;
      },
    }),
    [],
  );

  // measure the box; the canvas and the label grid always reserve their space
  useEffect(() => {
    const box = boxRef.current;
    if (box === null) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined && next > 0) setWidth(Math.round(next));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // pick a renderer once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const gl = renderer === 'canvas' ? null : createWaterlineGl(canvas);
    glRef.current = gl;
    setMode(gl === null ? 'canvas' : 'webgl');
    setGamut(gl?.p3 === true ? 'p3' : 'srgb');
    const lost = (event: Event) => {
      event.preventDefault();
      glRef.current = null;
      setMode('canvas');
    };
    canvas.addEventListener('webglcontextlost', lost);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      gl?.destroy();
      glRef.current = null;
    };
  }, [renderer]);

  // a 2D fallback needs a fresh canvas: a canvas that gave out a webgl2 context cannot give 2d
  const fallbackRef = useRef<HTMLCanvasElement | null>(null);

  const paint = useCallback(
    (time: number, breath: number) => {
      const current = modelRef.current;
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
      const gl = glRef.current;
      if (gl !== null && canvasRef.current !== null) {
        gl.setModel(current);
        gl.resize(current.width, current.sceneHeight, dpr);
        gl.draw({ time, breath, tide: tideRef.current });
        return;
      }
      const fallback = fallbackRef.current;
      if (fallback === null) return;
      fallback.width = Math.round(current.width * dpr);
      fallback.height = Math.round(current.sceneHeight * dpr);
      const ctx = fallback.getContext('2d');
      if (ctx !== null) drawWaterline2d(ctx, current, dpr);
    },
    [],
  );

  // frame loop: on demand, 30 fps while anything breathes, stop after 20 s idle or when hidden
  useEffect(() => {
    if (mode === 'pending') return;
    const calm = still || reducedMotion() || mode === 'canvas';
    const breathing = modelRef.current.slots.some((slot) => slot.breathes);
    let raf = 0;
    let last = 0;
    let idleSince = performance.now();
    const origin = performance.now();
    const tick = (now: number) => {
      raf = 0;
      if (globalThis.document?.hidden === true) return;
      if (now - last >= FRAME_MS) {
        last = now;
        clockRef.current = (now - origin) / 1000;
        paint(clockRef.current, breathing ? 1 : 0);
      }
      if (now - idleSince < IDLE_STOP_MS) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      idleSince = performance.now();
      if (calm) {
        paint(0, 0);
        return;
      }
      if (raf === 0) raf = requestAnimationFrame(tick);
    };
    kickRef.current = kick;
    paint(0, 0);
    kick();
    const onVisible = () => {
      if (globalThis.document?.hidden !== true) kick();
    };
    const box = boxRef.current;
    document.addEventListener('visibilitychange', onVisible);
    box?.addEventListener('pointermove', kick);
    box?.addEventListener('pointerdown', kick);
    return () => {
      if (raf !== 0) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
      box?.removeEventListener('pointermove', kick);
      box?.removeEventListener('pointerdown', kick);
    };
  }, [mode, still, paint]);

  // redraw on new stored values or a new size
  useEffect(() => {
    kickRef.current();
  }, [model]);

  const onKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = model.slots.length;
    if (count === 0) return;
    const at = focus ?? -1;
    if (event.key === 'ArrowRight' || event.key === 'j' || event.key === 'J') {
      setFocus(Math.min(count - 1, at + 1));
      event.preventDefault();
    } else if (event.key === 'ArrowLeft' || event.key === 'k' || event.key === 'K') {
      setFocus(Math.max(0, at <= 0 ? 0 : at - 1));
      event.preventDefault();
    } else if (event.key === 'Enter' && focus !== null) {
      const slot = model.slots[focus];
      if (slot !== undefined) onSelect?.(slot.symbol);
    }
  };

  return (
    <div
      ref={boxRef}
      className={className === undefined ? styles.root : styles.root + ' ' + className}
      style={{ height: model.height }}
      data-waterline-renderer={mode}
      data-waterline-gamut={gamut}
    >
      <div
        className={styles.figure}
        role="img"
        aria-label={model.summary}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setFocus(null)}
        style={{ height: model.sceneHeight }}
      >
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          style={{ height: model.sceneHeight, visibility: mode === 'canvas' ? 'hidden' : 'visible' }}
          aria-hidden="true"
        />
        {mode === 'canvas' ? (
          <canvas
            ref={(node) => {
              fallbackRef.current = node;
              if (node !== null) paint(0, 0);
            }}
            className={styles.canvas}
            style={{ height: model.sceneHeight }}
            aria-hidden="true"
          />
        ) : null}
        {model.slots.map((slot) =>
          focus === slot.index ? (
            <span
              key={slot.symbol}
              className={styles.focus}
              style={{ left: slot.x - FOCUS_RING / 2, top: model.lineY - slot.tip - FOCUS_RING / 2 }}
              aria-hidden="true"
            />
          ) : null,
        )}
      </div>
      <Labels model={model} focus={focus} onSelect={onSelect} />
      <A11yTable model={model} />
    </div>
  );
}
