'use client';

import { createContext, useContext, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';

import { lightAge } from './format';
import type { Proof } from './model';

const OpenProof = createContext<((proof: Proof) => void) | null>(null);

export function ProofRoot({ now, children }: { now: number | null; children: ReactNode }) {
  const [proof, setProof] = useState<Proof | null>(null);
  return (
    <OpenProof.Provider value={setProof}>
      {children}
      <TruthPanel proof={proof} now={now} onClose={() => setProof(null)} />
    </OpenProof.Provider>
  );
}

export function useProofPress(proof: Proof) {
  const open = useContext(OpenProof);
  const timer = useRef<number | null>(null);
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: () => {
      if (!open) return;
      clear();
      timer.current = window.setTimeout(() => open(proof), 480);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onClick: (event: MouseEvent) => {
      if (event.altKey && open) {
        event.preventDefault();
        open(proof);
      }
    },
  };
}

function TruthPanel({
  proof,
  now,
  onClose,
}: {
  proof: Proof | null;
  now: number | null;
  onClose: () => void;
}) {
  const age = proof && now !== null ? lightAge(proof.asOf, now) : null;
  return (
    <Dialog.Root open={proof !== null} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="orrery-overlay" />
        <Dialog.Content className="orrery-sheet truth">
          <Dialog.Title className="orrery-sheet-title">Ledger row</Dialog.Title>
          <Dialog.Description className="meta">Long-press or Alt-click any figure.</Dialog.Description>
          {proof ? (
            <dl>
              <dt>Value</dt>
              <dd>{proof.missing ? <i className="nosignal">NO SIGNAL</i> : proof.valueText}</dd>
              <dt>Table</dt>
              <dd>{proof.table ?? 'not stored'}</dd>
              <dt>Row</dt>
              <dd>{proof.row ?? 'not stored'}</dd>
              <dt>As of</dt>
              <dd>{proof.asOf ?? 'not stored'}</dd>
              <dt>Light age</dt>
              <dd>{age ?? 'not stored'}</dd>
              <dt>Missing</dt>
              <dd>{proof.missing ?? 'present'}</dd>
            </dl>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
