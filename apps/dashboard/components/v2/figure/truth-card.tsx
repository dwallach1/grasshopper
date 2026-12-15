'use client';

import { useEffect } from 'react';

import { pacificStamp } from './format';
import type { FigureProof } from './figure';

type TruthCardProps = {
  proof: FigureProof;
  lightAge: string;
  onClose: () => void;
};

/**
 * Glass proof card. TODO(WS3): replace with components/v2/truth when that
 * folder lands. The long-press hook stays here; the card is the slot.
 */
export function TruthCard({ proof, lightAge, onClose }: TruthCardProps) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const when = proof.observedAt === null ? 'no signal' : pacificStamp(proof.observedAt);

  return (
    <div className="v2-truth-layer" role="presentation" onClick={onClose}>
      <article
        className="v2-truth v2-glass"
        role="dialog"
        aria-label="Stored value"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="v2-truth-kicker">Stored</p>
        <p className="v2-truth-value">{proof.value}</p>
        <dl>
          <div>
            <dt>Source</dt>
            <dd>{proof.source}</dd>
          </div>
          <div>
            <dt>Row</dt>
            <dd>{proof.rowId ?? 'no signal'}</dd>
          </div>
          <div>
            <dt>As of</dt>
            <dd>{when}</dd>
          </div>
          <div>
            <dt>Light age</dt>
            <dd>{lightAge}</dd>
          </div>
        </dl>
        {proof.missingReason ? <p className="v2-hatch-label">{proof.missingReason}</p> : null}
        <button type="button" className="v2-truth-close" onClick={onClose}>
          Close
        </button>
      </article>
    </div>
  );
}
