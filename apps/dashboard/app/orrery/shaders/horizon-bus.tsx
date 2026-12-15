'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { ORRERY_BUDGET } from './tokens';

/** Screen-space ring the lensing pass reads. Mutated each frame; not React state. */
export interface HorizonLensRing {
  /** UV center, 0..1, y up. */
  nx: number;
  ny: number;
  /** UV radius of the ring. */
  radius: number;
  /** How far stars beside the ring are pulled. 0 disables the slot. */
  strength: number;
  /** Width of the lens band in UV. */
  band: number;
  /** 0..1 reddening, already evaluated from the closest gap. */
  alert: number;
  alertAngle: number;
  /** UV width of the bright core and the halo. */
  core: number;
  halo: number;
  /** 1 draws the photon ring in the lens pass, after the refraction. */
  glow: number;
  scarAngle: number;
  scarDepth: number;
}

export interface HorizonBus {
  rings: HorizonLensRing[];
}

const HorizonBusContext = createContext<HorizonBus | null>(null);

export function createHorizonBus(slots: number): HorizonBus {
  const count = Math.max(1, Math.min(ORRERY_BUDGET.horizonLensSlots, Math.floor(slots)));
  const rings: HorizonLensRing[] = [];
  for (let i = 0; i < count; i += 1) {
    rings.push({
      nx: 0.5,
      ny: 0.5,
      radius: 0,
      strength: 0,
      band: 0.02,
      alert: 0,
      alertAngle: 0,
      core: 0.004,
      halo: 0.02,
      glow: 0,
      scarAngle: 0,
      scarDepth: 0,
    });
  }
  return { rings };
}

/** One bus per canvas. Slots line up with `EventHorizon`'s `slot` prop. */
export function HorizonBus({ slots, children }: { slots: number; children: ReactNode }) {
  const bus = useMemo(() => createHorizonBus(slots), [slots]);
  return <HorizonBusContext.Provider value={bus}>{children}</HorizonBusContext.Provider>;
}

export function useHorizonBus(): HorizonBus | null {
  return useContext(HorizonBusContext);
}
