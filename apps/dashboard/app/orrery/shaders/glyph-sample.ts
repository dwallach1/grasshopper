export interface LumaGrid {
  width: number;
  height: number;
  /** Row-major 0..1 luminance. */
  luma: Float32Array;
}

export interface GlyphSample {
  /** xyz, centered, y up. Length is `count * 3` when ink exists, else 0. */
  positions: Float32Array;
  inkHits: number;
}

/**
 * Pick `count` ink pixels and map them into a world rectangle.
 * No ink returns an empty buffer — the caller shows NO SIGNAL instead of a guessed word.
 */
export function sampleGlyphPoints(
  grid: LumaGrid,
  count: number,
  width: number,
  height: number,
  seed: number,
  inkThreshold: number,
): GlyphSample {
  if (count <= 0 || grid.width <= 0 || grid.height <= 0 || !(width > 0) || !(height > 0)) {
    return { positions: new Float32Array(0), inkHits: 0 };
  }
  const ink: number[] = [];
  const threshold = Number.isFinite(inkThreshold) ? inkThreshold : 0.5;
  const cells = grid.width * grid.height;
  for (let i = 0; i < cells; i += 1) {
    if ((grid.luma[i] ?? 0) >= threshold) ink.push(i);
  }
  if (ink.length === 0) return { positions: new Float32Array(0), inkHits: 0 };

  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const pixel = ink[Math.floor(next() * ink.length) % ink.length] ?? ink[0] ?? 0;
    const px = pixel % grid.width;
    const py = Math.floor(pixel / grid.width);
    const jx = (next() - 0.5) / grid.width;
    const jy = (next() - 0.5) / grid.height;
    positions[i * 3] = (px / grid.width + jx - 0.5) * width;
    positions[i * 3 + 1] = (0.5 - (py / grid.height + jy)) * height;
    positions[i * 3 + 2] = 0;
  }
  return { positions, inkHits: ink.length };
}
