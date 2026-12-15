'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';

export interface TruthState {
  /** Long-press truth layer. Materials go to wireframe and drop their chroma. */
  active: boolean;
  /** 0 keeps chroma. 1 is fully desaturated. */
  desaturation: number;
}

const IDLE_TRUTH: TruthState = { active: false, desaturation: 0 };

const TruthContext = createContext<TruthState>(IDLE_TRUTH);

export function TruthLayer({
  active,
  desaturation,
  children,
}: TruthState & { children: ReactNode }) {
  const value = useMemo(() => ({ active, desaturation }), [active, desaturation]);
  return <TruthContext.Provider value={value}>{children}</TruthContext.Provider>;
}

export function useTruthState(): TruthState {
  return useContext(TruthContext);
}
