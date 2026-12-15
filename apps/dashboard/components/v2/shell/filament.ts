/** Geometry shared by the shell's waterline stand-in. TODO(WS2): replace with lib/waterline/layout.ts. */

export const HEIGHT_CLAMP_PCT = 12;
export const FILAMENT_WIDTH_MIN = 1.5;
export const FILAMENT_WIDTH_MAX = 4;

export type TipTemperature = 'lumen' | 'neutral' | 'ember' | 'signal';

export type StageName = 'none' | 'cost' | 'trail' | 'half_sold';

/** h/H = log1p(min(|d|, 12) / 1%) / log1p(12). Sign is separate. */
export function heightRatio(distancePct: number): number {
  const magnitude = Math.min(Math.abs(distancePct), HEIGHT_CLAMP_PCT);
  return Math.log1p(magnitude / 1) / Math.log1p(HEIGHT_CLAMP_PCT);
}

export function tipTemperature(distancePct: number): TipTemperature {
  if (distancePct < 0) return 'signal';
  if (distancePct < 2) return 'ember';
  if (distancePct < 5) return 'neutral';
  return 'lumen';
}

export function tipBreath(distancePct: number): boolean {
  return distancePct >= 0 && distancePct < 1;
}

export function priceDistancePct(price: number, line: number): number | null {
  if (price === 0) return null;
  return ((price - line) / price) * 100;
}

export function filamentWidths(weights: readonly number[]): number[] {
  if (weights.length === 0) return [];
  let low = weights[0] ?? 0;
  let high = low;
  for (const weight of weights) {
    if (weight < low) low = weight;
    if (weight > high) high = weight;
  }
  const span = FILAMENT_WIDTH_MAX - FILAMENT_WIDTH_MIN;
  return weights.map((weight) => {
    const t = high === low ? 0.5 : (weight - low) / (high - low);
    return FILAMENT_WIDTH_MIN + t * span;
  });
}

export function compareDistance(leftPct: number, leftSymbol: string, rightPct: number, rightSymbol: string): number {
  if (leftPct !== rightPct) return leftPct - rightPct;
  if (leftSymbol < rightSymbol) return -1;
  if (leftSymbol > rightSymbol) return 1;
  return 0;
}
