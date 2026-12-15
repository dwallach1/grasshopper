/** Pink noise synthesized in memory. Not a sample file. */

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Paul Kellet's pink filter over uniform noise in (−1, 1).
 * Peak-normalized to 1. Null when the length is not a short buffer.
 * `seed` must be an integer so a test can lock the filter.
 */
export function pinkNoiseSamples(sampleRate: number, seconds: number, seed: number): Float32Array | null {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) return null;
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 2) return null;
  if (!Number.isInteger(seed)) return null;
  const length = Math.floor(sampleRate * seconds);
  if (length < 2) return null;
  const random = mulberry32(seed);
  const out = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let peak = 0;
  for (let index = 0; index < length; index += 1) {
    const white = random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    out[index] = pink;
    const abs = Math.abs(pink);
    if (abs > peak) peak = abs;
  }
  if (!(peak > 0)) return null;
  for (let index = 0; index < length; index += 1) {
    const sample = out[index];
    if (sample === undefined) continue;
    out[index] = sample / peak;
  }
  return out;
}

/** One-second exponential tail for the fill bell. Alternating sign, no recorded room. */
export function bellImpulse(sampleRate: number, seconds: number): Float32Array | null {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) return null;
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 2) return null;
  const length = Math.floor(sampleRate * seconds);
  if (length < 2) return null;
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const t = index / sampleRate;
    const sign = index % 2 === 0 ? 1 : -1;
    out[index] = sign * 0.2 * Math.exp(-6 * t);
  }
  return out;
}
