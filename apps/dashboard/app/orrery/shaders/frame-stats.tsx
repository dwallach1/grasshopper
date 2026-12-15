'use client';

/* eslint-disable react-hooks/immutability -- the readout writes the draw-call count into a DOM node. */

import { useFrame } from '@react-three/fiber';

export interface FrameStatsProps {
  /** DOM node filled with this canvas's draw-call count. */
  target: { readonly current: HTMLElement | null };
}

/** Writes `renderer.info.render.calls` into a label. Dev galleries use this. */
export function FrameStats({ target }: FrameStatsProps) {
  useFrame(({ gl }) => {
    const node = target.current;
    if (!node) return;
    node.textContent = String(gl.info.render.calls);
  });
  return null;
}
