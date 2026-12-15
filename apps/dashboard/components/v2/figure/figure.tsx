'use client';

import { useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

import type { Traced } from '../../../lib/desk-v2/types';
import type { FigureTone } from '../shell/view';

export const PROOF_HOLD_MS = 500;

export type FigureProof = {
  id: string;
  source: string | null;
  rowId: string | null;
  field: string | null;
  value: string;
  observedAt: string | null;
  writer: string | null;
  missingReason: string | null;
};

export function proofOf(id: string, trace: Traced<unknown>, shown?: string): FigureProof {
  return {
    id,
    source: trace.source,
    rowId: trace.row_id,
    field: trace.field,
    value: trace.value === null ? 'no signal' : shown ?? String(trace.value),
    observedAt: trace.observed_at,
    writer: trace.writer,
    missingReason: trace.missing_reason,
  };
}

type FigureProps = {
  id: string;
  text: string | null;
  tone: FigureTone;
  size: 'display' | 'body';
  trace: Traced<number>;
  label: string;
  onProof: (proof: FigureProof) => void;
  children?: ReactNode;
};

/** A stored number. Long-press (or Alt+click) opens its Truth card. Missing is a hatch, never 0. */
export function Figure({ id, text, tone, size, trace, label, onProof }: FigureProps) {
  const missing = trace.value === null || text === null;
  const hold = useHold(() => onProof(proofOf(id, trace)));

  if (missing) {
    return (
      <button type="button" className={`v2-figure v2-figure-${size} v2-figure-missing`} {...hold} aria-label={`${label}, no signal`}>
        <span className="v2-hatch-label">no signal</span>
      </button>
    );
  }

  return (
    <button type="button" className={`v2-figure v2-figure-${size} v2-tone-${tone}`} {...hold} aria-label={label}>
      <span className="v2-amount" aria-hidden="true">{text}</span>
    </button>
  );
}

type HoldHandlers = {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onClick: (event: MouseEvent<HTMLElement>) => void;
};

export function useHold(onHold: () => void): HoldHandlers {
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
