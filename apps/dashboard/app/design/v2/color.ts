/**
 * OKLCH → sRGB and Display P3.
 * Matrices from CSS Color 4 (OKLab ↔ XYZ D65, Display P3 ↔ XYZ D65).
 * Contrast is WCAG 2 relative luminance on the encoded sRGB fallback.
 */

export type Oklch = {
  l: number;
  c: number;
  h: number;
  alpha: number;
};

export type Rgb = {
  r: number;
  g: number;
  b: number;
  alpha: number;
};

const P3_TO_XYZ: readonly [readonly number[], readonly number[], readonly number[]] = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];

const LMS_TO_XYZ: readonly [readonly number[], readonly number[], readonly number[]] = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.07637294974672142, -0.4214933324022432, 1.5869240198367816],
];

const XYZ_TO_LINEAR_SRGB: readonly [readonly number[], readonly number[], readonly number[]] = [
  [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
  [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
  [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
];

function multiply(
  matrix: readonly [readonly number[], readonly number[], readonly number[]],
  vector: readonly [number, number, number],
): [number, number, number] {
  return [
    (matrix[0][0] ?? 0) * vector[0] + (matrix[0][1] ?? 0) * vector[1] + (matrix[0][2] ?? 0) * vector[2],
    (matrix[1][0] ?? 0) * vector[0] + (matrix[1][1] ?? 0) * vector[1] + (matrix[1][2] ?? 0) * vector[2],
    (matrix[2][0] ?? 0) * vector[0] + (matrix[2][1] ?? 0) * vector[1] + (matrix[2][2] ?? 0) * vector[2],
  ];
}

function invertMatrix(
  matrix: readonly [readonly number[], readonly number[], readonly number[]],
): [readonly number[], readonly number[], readonly number[]] {
  const a = matrix[0][0] ?? 0;
  const b = matrix[0][1] ?? 0;
  const c = matrix[0][2] ?? 0;
  const d = matrix[1][0] ?? 0;
  const e = matrix[1][1] ?? 0;
  const f = matrix[1][2] ?? 0;
  const g = matrix[2][0] ?? 0;
  const h = matrix[2][1] ?? 0;
  const i = matrix[2][2] ?? 0;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const D = c * h - b * i;
  const E = a * i - c * g;
  const F = b * g - a * h;
  const G = b * f - c * e;
  const H = c * d - a * f;
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  return [
    [A / det, D / det, G / det],
    [B / det, E / det, H / det],
    [C / det, F / det, I / det],
  ];
}

const XYZ_TO_P3 = invertMatrix(P3_TO_XYZ);

function encodeTransfer(channel: number): number {
  const sign = channel < 0 ? -1 : 1;
  const abs = Math.abs(channel);
  const encoded = abs <= 0.0031308 ? 12.92 * abs : 1.055 * abs ** (1 / 2.4) - 0.055;
  return Math.min(1, Math.max(0, sign * encoded));
}

function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function oklchToOklab(color: Oklch): readonly [number, number, number] {
  const radians = (color.h * Math.PI) / 180;
  return [color.l, color.c * Math.cos(radians), color.c * Math.sin(radians)];
}

function oklabToXyz(lab: readonly [number, number, number]): [number, number, number] {
  const lCone = lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2];
  const mCone = lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2];
  const sCone = lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2];
  return multiply(LMS_TO_XYZ, [lCone ** 3, mCone ** 3, sCone ** 3]);
}

export function oklchToSrgb(color: Oklch): Rgb {
  const linear = multiply(XYZ_TO_LINEAR_SRGB, oklabToXyz(oklchToOklab(color)));
  return {
    r: encodeTransfer(linear[0]),
    g: encodeTransfer(linear[1]),
    b: encodeTransfer(linear[2]),
    alpha: color.alpha,
  };
}

export function oklchToP3(color: Oklch): Rgb {
  const linear = multiply(XYZ_TO_P3, oklabToXyz(oklchToOklab(color)));
  return {
    r: encodeTransfer(linear[0]),
    g: encodeTransfer(linear[1]),
    b: encodeTransfer(linear[2]),
    alpha: color.alpha,
  };
}

function channelByte(channel: number): number {
  return Math.round(Math.min(1, Math.max(0, channel)) * 255);
}

export function srgbCss(color: Oklch): string {
  const rgb = oklchToSrgb(color);
  const r = channelByte(rgb.r);
  const g = channelByte(rgb.g);
  const b = channelByte(rgb.b);
  if (color.alpha >= 1) {
    const hex = [r, g, b].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return `#${hex}`;
  }
  return `rgba(${r}, ${g}, ${b}, ${trimFloat(color.alpha)})`;
}

export function p3Css(color: Oklch): string {
  const rgb = oklchToP3(color);
  const channels = `${trimFloat(rgb.r)} ${trimFloat(rgb.g)} ${trimFloat(rgb.b)}`;
  if (color.alpha >= 1) return `color(display-p3 ${channels})`;
  return `color(display-p3 ${channels} / ${trimFloat(color.alpha)})`;
}

export function oklchCss(color: Oklch): string {
  const body = `${trimFloat(color.l)} ${trimFloat(color.c)} ${trimFloat(color.h)}`;
  if (color.alpha >= 1) return `oklch(${body})`;
  return `oklch(${body} / ${trimFloat(color.alpha)})`;
}

function trimFloat(value: number): string {
  return value.toFixed(4).replace(/0+$/u, '').replace(/\.$/u, '');
}

export function relativeLuminance(color: Oklch): number {
  const rgb = oklchToSrgb(color);
  const r = linearize(rgb.r);
  const g = linearize(rgb.g);
  const b = linearize(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast. Order does not matter. */
export function contrastRatio(foreground: Oklch, background: Oklch): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}
