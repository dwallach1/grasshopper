'use client';

import { createContext, useContext, type ReactNode } from 'react';

import { DEFAULT_ORRERY_RENDERER, type OrreryRendererKind } from './tokens';

const RendererContext = createContext<OrreryRendererKind>(DEFAULT_ORRERY_RENDERER);

/**
 * Opt in to the WebGPU / TSL particle path.
 * Omit it and every particle system stays on the WebGL2 FBO ping-pong.
 */
export function OrreryRendererProvider({
  kind,
  children,
}: {
  kind: OrreryRendererKind;
  children: ReactNode;
}) {
  return <RendererContext.Provider value={kind}>{children}</RendererContext.Provider>;
}

export function useOrreryRenderer(): OrreryRendererKind {
  return useContext(RendererContext);
}
