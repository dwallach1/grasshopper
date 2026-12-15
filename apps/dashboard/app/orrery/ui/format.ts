/** Format stored numbers. Callers pass a real value; a missing value never reaches these. */

export function usd(value: number): string {
  const negative = value < 0;
  const fixed = Math.abs(value).toFixed(2);
  const [whole, frac] = fixed.split('.');
  const grouped = (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}$${grouped}.${frac ?? '00'}`;
}

export function signedUsd(value: number): string {
  if (value > 0) return `+${usd(value)}`;
  return usd(value);
}

/** Percent points. 0.4 renders as 0.40%. */
export function pctPoints(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}

export function signedPctPoints(value: number, digits = 2): string {
  const body = Math.abs(value).toFixed(digits);
  if (value > 0) return `+${body}%`;
  if (value < 0) return `-${body}%`;
  return `${body}%`;
}

export function countText(value: number): string {
  return String(value);
}

export function lightAge(asOf: string | null, nowMs: number): string | null {
  if (asOf === null || asOf === '') return null;
  const ms = Date.parse(asOf);
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.max(0, Math.round((nowMs - ms) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${String(hours)}h`;
  return `${String(Math.floor(hours / 24))}d`;
}

export function shortDay(iso: string): string {
  return iso.slice(0, 10);
}

export function gaugeArc(fromPct: number, toPct: number): string {
  const start = 150 + (clampPct(fromPct) / 100) * 240;
  const end = 150 + (clampPct(toPct) / 100) * 240;
  if (end - start < 0.4) return '';
  const large = end - start > 180 ? 1 : 0;
  return `M ${polar(80, 88, 58, start)} A 58 58 0 ${String(large)} 1 ${polar(80, 88, 58, end)}`;
}

export function gaugeTick(pct: number): string {
  const deg = 150 + (clampPct(pct) / 100) * 240;
  return `M ${polar(80, 88, 52, deg)} L ${polar(80, 88, 62, deg)}`;
}

export function sparkline(values: readonly number[]): string | null {
  if (values.length < 2) return null;
  let min = values[0] ?? 0;
  let max = min;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const span = max - min || 1;
  const last = values.length - 1;
  return values.map((value, index) => {
    const x = (index / last) * 64;
    const y = 16 - ((value - min) / span) * 14;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

function clampPct(value: number): number {
  if (value < 0) return 0;
  if (value > 100) return 100;
  return value;
}

function polar(cx: number, cy: number, radius: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  const x = cx + radius * Math.cos(rad);
  const y = cy + radius * Math.sin(rad);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}
