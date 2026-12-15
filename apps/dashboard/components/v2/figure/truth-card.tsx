'use client';

import { useEffect } from 'react';

import { pacificStamp } from './format';
import type { FigureProof } from './figure';

type TruthCardProps = {
  proof: FigureProof;
  lightAge: string | null;
  onClose: () => void;
};

function stamp(value: string | null): string | null {
  if (value === null) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return Number.isFinite(Date.parse(value)) ? pacificStamp(value) : value;
}

function Cell({ term, value }: { term: string; value: string | null }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{value === null ? <span className="v2-hatch-label">no signal</span> : value}</dd>
    </div>
  );
}

/** Glass proof card: the source table, row, field, value and as-of behind one pixel. */
export function TruthCard({ proof, lightAge, onClose }: TruthCardProps) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="v2-truth-layer" role="presentation" onClick={onClose}>
      <article
        className="v2-truth v2-glass"
        role="dialog"
        aria-label="Stored value"
        data-region="truth"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="v2-truth-kicker">Stored value</p>
        <p className="v2-truth-value">{proof.value}</p>
        <dl>
          <Cell term="Source" value={proof.source} />
          <Cell term="Row" value={proof.rowId} />
          <Cell term="Field" value={proof.field} />
          <Cell term="As of" value={stamp(proof.observedAt)} />
          <Cell term="Writer" value={proof.writer} />
          <Cell term="Light age" value={lightAge} />
        </dl>
        {proof.missingReason ? <p className="v2-truth-reason">{proof.missingReason.replaceAll('_', ' ')}</p> : null}
        <button type="button" className="v2-truth-close" onClick={onClose}>
          Close
        </button>
      </article>
    </div>
  );
}
