import { ORRERY_BUDGET } from './tokens';

export interface AngleDepth {
  /** Radians around the ring. */
  angle: number;
  /** 0..1 scar strength. The caller normalizes the closest approach. */
  depth: number;
}

const TAU = Math.PI * 2;

/**
 * 1D stamp of breach scars, RGBA so it uploads as a normal data texture.
 * Bins wrap at the seam. A deeper scar wins when two land in one bin.
 */
export function stampAngles(scars: readonly AngleDepth[], bins: number = ORRERY_BUDGET.scarBins): Uint8Array {
  const count = Math.max(1, Math.floor(bins));
  const data = new Uint8Array(count * 4);
  for (const scar of scars) {
    if (!Number.isFinite(scar.angle) || !Number.isFinite(scar.depth)) continue;
    const wrapped = ((scar.angle % TAU) + TAU) % TAU;
    const index = Math.min(count - 1, Math.floor((wrapped / TAU) * count));
    const byte = Math.round(Math.min(1, Math.max(0, scar.depth)) * 255);
    const offset = index * 4;
    if (byte > (data[offset] ?? 0)) {
      data[offset] = byte;
      data[offset + 1] = byte;
      data[offset + 2] = byte;
      data[offset + 3] = 255;
    }
  }
  return data;
}
