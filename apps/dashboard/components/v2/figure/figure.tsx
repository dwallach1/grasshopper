'use client';

import { useRef, type MouseEvent, type PointerEvent } from 'react';

import type { Traced } from '../shell/traced';
import type { FigureTone } from '../shell/home-model';

export const PROOF_HOLD_MS = 500;

export type FigureProof = {
  id: string;
  source: string;
  rowId: string | null;
  value: string;
  observedAt: string | null;
  missingReason: string | null;
};

type FigureProps = {
  id: string;
  text: string;
  tone: FigureTone;
  size: 'display' | 'body';
  trace: Traced<number>;
  label: string;
  onProof: (proof: FigureProof) => void;
};

export function Figure({ id, text, tone, size, trace, label, onProof }: FigureProps) {
  const missing = trace.value === null || trace.missingReason !== null;
  const proof = (): FigureProof => ({
    id,
    source: trace.source,
    rowId: trace.rowId,
    value: trace.value === null ? 'no signal' : String(trace.value),
    observedAt: trace.observedAt,
    missingReason: trace.missingReason,
  });
  const hold = useHold(() => onProof(proof()));

  if (missing) {
    return (
      <button type="button" className="v2-figure v2-figure-missing" {...hold} aria-label={`${label}, no signal`}>
        <span className="v2-hatch-label">no signal</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`v2-figure v2-figure-${size} v2-tone-${tone}`}
      {...hold}
      aria-label={label}
    >
      <span className="v2-amount" aria-hidden="true">{text}</span>
    </button>
  );
}

type HoldHandlers = {
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
};

function useHold(onHold: () => void): HoldHandlers {
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);

  function clear() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }

  return {
    onPointerDown(event) {
      if (event.button !== 0) return;
      clear();
      origin.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        timer.current = null;
        onHold();
      }, PROOF_HOLD_MS);
    },
    onPointerMove(event) {
      const start = origin.current;
      if (start === null) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > 8) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onClick(event) {
      if (!event.altKey) return;
      event.preventDefault();
      onHold();
    },
  };
}
