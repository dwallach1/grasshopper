/**
 * ORRERY visual tokens. The CSS in app/orrery/ui/orrery.css mirrors these values.
 * Gain and loss are never color-only: gain is an upward mark and a solid fill,
 * loss is a downward mark and a hollow fill.
 */

export const PALETTE = {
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

export const TYPE = {
  sans: '"Geist", "Geist Sans", ui-sans-serif, system-ui, sans-serif',
  mono: '"Geist Mono", ui-monospace, monospace',
  serif: '"Instrument Serif", "Iowan Old Style", Palatino, serif',
  pixel: '"Geist Pixel", "Geist Mono", ui-monospace, monospace',
} as const;

/** 8pt grid. Every padding, gap, and radius in the shell is a multiple of this. */
export const GRID = 8;

export const TYPE_SCALE = {
  micro: 11,
  caption: 12,
  body: 13,
  ui: 15,
  title: 18,
  deck: 22,
  voice: 32,
  display: 44,
} as const;

export const MOTION = {
  arrive: 'cubic-bezier(0.16, 1, 0.3, 1)',
  depart: 'cubic-bezier(0.7, 0, 0.84, 0)',
  camera: 'cubic-bezier(0.65, 0, 0.35, 1)',
  arriveMs: 480,
  departMs: 240,
  spring: { stiffness: 420, damping: 38, mass: 0.9 },
} as const;

/** Playbook bands drawn on the deployment dial. They are rules, not measurements. */
export const DEPLOYMENT_RULE = {
  sockets: 8,
  earningsSeats: 2,
  targetLow: 60,
  targetHigh: 80,
  cap: 90,
  nearLinePct: 2,
  lightAgeMinutes: 15,
} as const;

export const DEPLOYMENT_RULE_LABEL = 'Rule 60–80 · cap 90';
