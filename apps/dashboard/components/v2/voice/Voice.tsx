'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import type { VoiceRow } from '../../../lib/desk-v2/types';
import { proofOf, useHold, type FigureProof } from '../figure/figure';
import { pacificClock, pacificStamp } from '../figure/format';
import styles from './voice.module.css';

/** 40 ms a word (bible §6.4, the type token). The text is the stored text; only the reveal is timed. */
export const WORD_MS = 40;

const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeReduced(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => true);
}

/** Split stored text into the reveal steps. Joined back, the steps are the stored text exactly. */
export function revealSteps(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [text];
}

type Props = {
  readonly row: VoiceRow;
  readonly onProof: (proof: FigureProof) => void;
  /** Type the row in word by word. Off under reduced motion; a tap shows it whole. */
  readonly reveal?: boolean;
  /** 'clock' shows 4:23 PM PT; 'day' shows Mon Dec 7 9:05 AM PT. */
  readonly stamp?: 'clock' | 'day';
  readonly clamp?: boolean;
};

/** One stored sentence in the agent's voice: kind glyph, serif text, time. Long-press proves the row. */
export function VoiceLine({ row, onProof, reveal = false, stamp = 'clock', clamp = true }: Props) {
  const reduced = useReducedMotion();
  const steps = revealSteps(row.text);
  const animate = reveal && !reduced;
  const [shown, setShown] = useState(animate ? 0 : steps.length);
  const [open, setOpen] = useState(!clamp);
  const hold = useHold(() => onProof(proofOf(row.traced.row_id ?? 'voice', row.traced, row.text)));

  useEffect(() => {
    if (!animate || shown >= steps.length) return;
    const timer = window.setTimeout(() => setShown((count) => count + 1), WORD_MS);
    return () => window.clearTimeout(timer);
  }, [animate, shown, steps.length]);

  const typing = shown < steps.length;
  const visible = typing ? steps.slice(0, shown).join('') : row.text;
  const when = Number.isFinite(Date.parse(row.at)) ? (stamp === 'day' ? pacificStamp(row.at) : pacificClock(row.at) + ' PT') : null;

  return (
    <article className={styles.row} data-voice-kind={row.kind} data-thought={row.thought ? 'true' : 'false'}>
      <button
        type="button"
        className={styles.button}
        aria-expanded={clamp ? open : undefined}
        aria-label={row.text}
        {...hold}
        onClick={(event) => {
          if (event.altKey) {
            hold.onClick(event);
            return;
          }
          if (typing) {
            setShown(steps.length);
            return;
          }
          if (clamp) setOpen((value) => !value);
        }}
      >
        <span className={styles.glyph} aria-hidden="true">{row.glyph}</span>
        <span className={styles.body}>
          <span className={open ? styles.text : styles.textClamped} aria-hidden="true">
            {visible}
            {typing ? <span className={styles.caret} /> : null}
          </span>
          {when === null ? <span className="v2-hatch-label">no signal</span> : <time className={styles.time} dateTime={row.at}>{when}</time>}
        </span>
      </button>
    </article>
  );
}

/** A short column of stored sentences, newest first. Empty is a hatch, not a blank. */
export function VoiceList({
  rows,
  onProof,
  title = 'Its words',
  stamp = 'day',
  revealFirst = false,
}: {
  readonly rows: readonly VoiceRow[];
  readonly onProof: (proof: FigureProof) => void;
  readonly title?: string;
  readonly stamp?: 'clock' | 'day';
  readonly revealFirst?: boolean;
}) {
  return (
    <section className={styles.list} aria-label={title} data-region="voice">
      <p className={styles.kicker}>{title}</p>
      {rows.length === 0 ? (
        <span className="v2-hatch-label">no signal</span>
      ) : (
        rows.map((row, index) => (
          <VoiceLine key={(row.traced.row_id ?? row.at) + ':' + String(index)} row={row} onProof={onProof} stamp={stamp} reveal={revealFirst && index === 0} />
        ))
      )}
    </section>
  );
}
