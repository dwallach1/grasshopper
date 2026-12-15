'use client';

import { useCallback, useState , type ReactNode } from 'react';

import type { Traced } from '../../../lib/desk-v2/types';
import { Figure, proofOf, useHold, type FigureProof } from '../figure/figure';
import { pacificStamp } from '../figure/format';
import { TruthCard } from '../figure/truth-card';
import styles from './letter.module.css';
import type { LetterFigure, LetterModel, LetterSegment } from './model';
import { CARD } from './ShareCard';

export type LetterContext = { readonly steward: string; readonly last4: string | null; readonly lightAge: string | null };

/** Nightfall: the stored letter, signed, with every bound number provable and the share card beside it. */
export function LetterView({ model, context, status }: { readonly model: LetterModel; readonly context: LetterContext; readonly status?: ReactNode }) {
  const [proof, setProof] = useState<FigureProof | null>(null);
  const close = useCallback(() => setProof(null), []);
  const byKey = new Map(model.figures.map((figure) => [figure.key, figure]));
  const cardHref = '/letter/' + model.date + '/og';
  return (
    <>
      <main className={styles.page} data-letter={model.date}>
        <nav className={styles.top} aria-label="Letter">
          <a className={styles.back} href="/v2">
            <span aria-hidden="true">‹</span> Book
          </a>
          <span className={styles.identity}>
            {context.steward}
            {context.last4 === null ? null : <span> · {context.last4}</span>}
            {status}
          </span>
        </nav>
        <article className={styles.letter} data-region="letter-body">
          <p className={styles.kicker}>
            <span className={styles.moon} aria-hidden="true" />
            Letter · {model.dateLabel}
          </p>
          <p className={styles.body}>
            {model.segments.map((segment, index) => (
              <Segment key={String(index)} segment={segment} figure={segment.kind === 'figure' ? byKey.get(segment.key) ?? null : null} body={model.body} onProof={setProof} />
            ))}
          </p>
          <footer className={styles.sign}>
            <span className={styles.signature}>— {context.steward}</span>
            {model.publishedAt === null ? <span className="v2-hatch-label">published no signal</span> : <time dateTime={model.publishedAt}>written {pacificStamp(model.publishedAt)}</time>}
          </footer>
        </article>

        <section className={styles.numbers} aria-label="The stored numbers" data-region="letter-figures">
          <p className={styles.kicker}>The stored numbers</p>
          <dl className={styles.grid}>
            {model.figures.map((figure) => (
              <div key={figure.key} className={styles.cell} data-figure={figure.key}>
                <dt>{figure.label}</dt>
                <dd>
                  <Figure id={'letter-' + figure.key} text={figure.text} tone={figure.tone} size="body" trace={figure.trace} label={figure.label} onProof={setProof} />
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={styles.share} aria-label="Share card" data-region="share-card">
          <p className={styles.kicker}>Share card</p>
          <a className={styles.cardLink} href={cardHref}>
            {/* The card is the og route's own PNG; next/image cannot optimize it in the static export. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.card} src={cardHref} width={CARD.width} height={CARD.height} alt={'Share card for the ' + model.dateLabel + ' letter: the same stored numbers as this page.'} />
          </a>
          <p className={styles.caption}>1200 × 630, drawn from the same stored row as the letter.</p>
        </section>
      </main>
      {proof === null ? null : <TruthCard proof={proof} lightAge={context.lightAge} onClose={close} />}
    </>
  );
}

function Segment({
  segment,
  figure,
  body,
  onProof,
}: {
  readonly segment: LetterSegment;
  readonly figure: LetterFigure | null;
  readonly body: Traced<string>;
  readonly onProof: (proof: FigureProof) => void;
}) {
  if (segment.kind === 'text') return <>{segment.text}</>;
  if (segment.kind === 'figure' && figure !== null) return <Bound text={segment.text} figure={figure} onProof={onProof} />;
  return <Written text={segment.text} body={body} onProof={onProof} />;
}

function Bound({ text, figure, onProof }: { readonly text: string; readonly figure: LetterFigure; readonly onProof: (proof: FigureProof) => void }) {
  const hold = useHold(() => onProof(proofOf('letter-' + figure.key, figure.trace)));
  return (
    <button type="button" className={styles.bound} data-bound={figure.key} aria-label={text + ', ' + figure.label + ', stored'} {...hold}>
      {text}
    </button>
  );
}

function Written({ text, body, onProof }: { readonly text: string; readonly body: Traced<string>; readonly onProof: (proof: FigureProof) => void }) {
  const hold = useHold(() =>
    onProof({
      id: 'letter-written',
      source: body.source,
      rowId: body.row_id,
      field: 'body',
      value: text + ' (as written)',
      observedAt: body.observed_at,
      writer: body.writer,
      missingReason: 'not_bound_to_a_stored_number',
    }),
  );
  return (
    <button type="button" className={styles.written} data-written={text} aria-label={text + ', as written, not a stored number'} {...hold}>
      {text}
    </button>
  );
}
