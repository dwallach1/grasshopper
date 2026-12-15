import type { EmberSource } from '../particles/ember-trails';
import type { MemoryStarDatum } from '../particles/memory-sky';
import { mulberry32 } from '../signals';
import { ORRERY_PALETTE } from '../tokens';

/**
 * Example props for the dev gallery. These are not ledger rows.
 * Each card prints the same numbers next to the canvas.
 */

export const GALLERY_FONT = '600 72px "IBM Plex Mono", ui-monospace, monospace';
export const GALLERY_BADGE_FONT = '600 42px "IBM Plex Mono", ui-monospace, monospace';

export const EXAMPLE_POST = {
  bloomLuminanceThreshold: 1,
  bloomLuminanceSmoothing: 0.28,
  bloomIntensity: 0.38,
  bloomRadius: 0.62,
  bloomResolutionScale: 0.5,
  exposure: 1,
  aoIntensity: 0.4,
  aoRadius: 0.12,
  aoColor: '#05060A',
  grainOpacity: 0.07,
  nightfallWhite: 2.2,
  nightfallShadow: '#8EA0C8',
  nightfallLift: '#E4C7A8',
  nightfallDim: 0.28,
  chromaticOffset: 0.0004,
  chromaticModulation: 0.62,
  vignetteOffset: 0.34,
  vignetteDarkness: 0.42,
} as const;

export const EXAMPLE_EMBERS: readonly EmberSource[] = [
  { id: 'MCO', origin: [-0.15, 0.2, 0], horizon: [1.25, 0.28, 0], gapToStop: 0.004 },
  { id: 'ORCL', origin: [0.05, -0.35, 0.05], horizon: [0.15, -1.25, 0], gapToStop: 0.018 },
  { id: 'VEEV', origin: [-0.7, 0.45, 0], horizon: [-1.35, 0.55, 0], gapToStop: 0.11 },
  { id: 'AVAV', origin: [0.45, 0.55, 0], horizon: [1.2, 0.7, 0], gapToStop: null },
];

export const EXAMPLE_MEMORY: readonly MemoryStarDatum[] = [
  { id: 'win', position: [0.15, 0.35, 0.2], realizedReturn: 0.42, outcome: 'gain' },
  { id: 'loss', position: [-0.7, -0.15, 0.1], realizedReturn: -0.11, outcome: 'loss' },
  { id: 'flat', position: [0.55, -0.45, -0.05], realizedReturn: 0, outcome: 'flat' },
  { id: 'missing', position: [-0.15, 0.62, 0.25], realizedReturn: null, outcome: null },
];

export interface ShellField {
  positions: readonly (readonly [number, number, number])[];
  brightness: readonly number[];
}

/** Even shell of backdrop stars. Brightness is the example field, labeled by seed. */
export function exampleShell(seed: number, count: number, radius: number): ShellField {
  const random = mulberry32(seed);
  const positions: [number, number, number][] = [];
  const brightness: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const z = random() * 2 - 1;
    const turn = random() * Math.PI * 2;
    const ring = Math.sqrt(Math.max(0, 1 - z * z)) * radius;
    positions.push([Math.cos(turn) * ring, z * radius * 0.72, Math.sin(turn) * ring]);
    brightness.push(0.25 + random() * 1.1);
  }
  return { positions, brightness };
}

/** Stars in the ring's plane so the gravitational bend is visible as a still. */
export function exampleDisk(seed: number, count: number, inner: number, outer: number): ShellField {
  const random = mulberry32(seed);
  const positions: [number, number, number][] = [];
  const brightness: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const turn = random() * Math.PI * 2;
    const radius = inner + (outer - inner) * Math.sqrt(random());
    positions.push([Math.cos(turn) * radius, Math.sin(turn) * radius, (random() - 0.5) * 0.04]);
    brightness.push(0.35 + random() * 1.4);
  }
  return { positions, brightness };
}

export const PALETTE = ORRERY_PALETTE;
