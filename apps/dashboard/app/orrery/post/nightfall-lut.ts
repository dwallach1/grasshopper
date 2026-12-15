export interface RgbChannel {
  r: number;
  g: number;
  b: number;
}

export const NIGHTFALL_LUT_BINS = 256;

/**
 * Grade of a neutral ramp, one texel per bin. The nightfall pass uses it as a
 * luminance LUT and keeps the pixel's chroma. No authored image is shipped;
 * the buffer is rebuilt from the caller's shadow, lift, and dim.
 */
export function writeNightfallLut(
  target: Uint8Array,
  shadow: RgbChannel,
  lift: RgbChannel,
  dim: number,
): void {
  const bins = Math.min(NIGHTFALL_LUT_BINS, Math.floor(target.length / 4));
  const shade = Number.isFinite(dim) ? Math.min(0.85, Math.max(0, dim)) : 0;
  const last = Math.max(1, bins - 1);
  for (let i = 0; i < bins; i += 1) {
    const luma = i / last;
    const highlight = luma * luma;
    const body = 1 - highlight;
    const gain = (1 - shade) * luma;
    const offset = i * 4;
    target[offset] = toByte(gain * (shadow.r * body + lift.r * highlight));
    target[offset + 1] = toByte(gain * (shadow.g * body + lift.g * highlight));
    target[offset + 2] = toByte(gain * (shadow.b * body + lift.b * highlight));
    target[offset + 3] = 255;
  }
}

function toByte(channel: number): number {
  if (!Number.isFinite(channel)) return 0;
  return Math.round(Math.min(1, Math.max(0, channel)) * 255);
}
