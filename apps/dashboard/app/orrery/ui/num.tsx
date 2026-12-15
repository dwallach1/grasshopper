'use client';

import { useProofPress } from './proof';
import type { Proof } from './model';

const FOCUSABLE = 0;

export function Num({ proof, dim = false }: { proof: Proof; dim?: boolean }) {
  const press = useProofPress(proof);
  const missing = proof.missing !== null;
  const tone = !missing && proof.valueText.startsWith('-') ? 'num loss' : !missing && proof.valueText.startsWith('+') ? 'num gain' : 'num';
  return (
    <span
      className={missing ? 'num is-missing' : dim ? `${tone} is-dim` : tone}
      role="button"
      tabIndex={FOCUSABLE}
      aria-label={missing ? `${proof.label} no signal` : `${proof.label} ${proof.valueText}`}
      {...press}
    >
      {missing ? <i className="nosignal">NO SIGNAL</i> : proof.valueText}
    </span>
  );
}
