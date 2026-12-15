'use client';

import { useRef, type PointerEvent, type ReactNode } from 'react';

import type { Traced } from '../../../lib/desk-v2/types';

const HOLD_MS = 500;

export function TruthTarget({
  traced,
  hot,
  label,
  display,
  lamp,
  className,
  children,
  onProve,
}: {
  traced: Traced<number | string>;
  hot: boolean;
  label: string;
  display: string | null;
  lamp?: string;
  className?: string;
  children: ReactNode;
  onProve: (traced: Traced<number | string>, display: string | null) => void;
}) {
  const timer = useRef<number | null>(null);

  function clear() {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
  }

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.altKey) {
      onProve(traced, display);
      return;
    }
    clear();
    timer.current = window.setTimeout(() => onProve(traced, display), HOLD_MS);
  }

  return (
    <button
      type="button"
      className={className}
      data-prove={label}
      data-lamp-state={lamp}
      data-hot={hot ? 'true' : 'false'}
      aria-pressed={hot}
      aria-label={`${label}. Hold to show the ledger row.`}
      onPointerDown={down}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onClick={(event) => {
        if (event.altKey) onProve(traced, display);
      }}
    >
      {children}
    </button>
  );
}
