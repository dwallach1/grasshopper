/**
 * ORRERY visual system from the design bible.
 * These are palette, motion, and budget tokens — not ledger values.
 * Scene code passes stored numbers into the components as props.
 */

export const ORRERY_PALETTE = {
  void: '#05060A',
  deep: '#0B0E16',
  hairline: '#1C2230',
  starlight: '#E8ECF4',
  dust: '#8A93A6',
  aurora: '#3DF5A7',
  ember: '#FF5A4E',
  horizon: '#FFB547',
  ion: '#7AA2FF',
  nosignal: '#3A3F4B',
  quantanamo: '#5CE1E6',
  oddsborne: '#B18CFF',
  bandit: '#FF6AD5',
} as const;

export type OrreryPaletteToken = keyof typeof ORRERY_PALETTE;

/** Cubic-bezier control points and the durations the bible assigns them. */
export const ORRERY_MOTION = {
  arrive: { x1: 0.16, y1: 1, x2: 0.3, y2: 1, minMs: 420, maxMs: 700 },
  depart: { x1: 0.7, y1: 0, x2: 0.84, y2: 0, ms: 240 },
  camera: { x1: 0.65, y1: 0, x2: 0.35, y2: 1, minMs: 900, maxMs: 1400 },
  /** Resting atmosphere period. Day change shortens it. */
  breathePeriodSeconds: 4,
} as const;

/**
 * iPhone 13 / Safari 26 budget for the home scene.
 * Particle ceilings differ by backend; the stricter of backend and effect wins.
 */
export const ORRERY_BUDGET = {
  fpsTarget: 60,
  fpsFloor: 30,
  dprMax: 2,
  dprRegress: 1.5,
  drawCalls: 120,
  textureBytes: 80 * 1024 * 1024,
  textureEdge: 2048,
  particlesWebgl2: 30_000,
  particlesWebgpu: 150_000,
  firstLightWebgpu: 60_000,
  nebulaWebgl2: 8_000,
  nebulaWebgpu: 40_000,
  embers: 4_000,
  bloomResolutionScale: 0.5,
  /** Breach scars are a 1D stamp. One texel per angle bin. */
  scarBins: 512,
  reactorSockets: 8,
  reactorGoldSockets: 4,
  cometSegments: 48,
  horizonLensSlots: 4,
} as const;

export type OrreryRendererKind = 'webgl2' | 'webgpu';

/** WebGL2 is the default. WebGPU / TSL mounts only when the caller opts in. */
export const DEFAULT_ORRERY_RENDERER: OrreryRendererKind = 'webgl2';
