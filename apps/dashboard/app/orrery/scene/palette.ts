/** Orrery palette. Hex values are the bible tokens. Missing data uses the hatch, not a guessed hue. */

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

export function hueColor(hue: 'up' | 'down' | 'flat' | 'unmarked'): string {
  if (hue === 'up') return PALETTE.aurora;
  if (hue === 'down') return PALETTE.ember;
  if (hue === 'flat') return PALETTE.horizon;
  return PALETTE.nosignal;
}
