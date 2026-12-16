/** Formatting. A null figure is "no signal" — never 0. */
export const NO_SIGNAL = 'no signal';

const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function money(v: number | null | undefined, digits: 0 | 2 = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_SIGNAL;
  return (digits === 0 ? usd0 : usd2).format(v);
}

export function signedMoney(v: number | null | undefined, digits: 0 | 2 = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_SIGNAL;
  const s = money(Math.abs(v), digits);
  return (v > 0 ? '+' : v < 0 ? '−' : '±') + s;
}

export function pct(v: number | null | undefined, digits = 1, signed = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_SIGNAL;
  const s = Math.abs(v * 100).toFixed(digits) + '%';
  if (!signed) return (v < 0 ? '−' : '') + s;
  return (v > 0 ? '+' : v < 0 ? '−' : '±') + s;
}

export function price(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_SIGNAL;
  return v >= 1000 ? usd2.format(v) : '$' + v.toFixed(2);
}

export function qty(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_SIGNAL;
  if (v >= 100) return v.toFixed(0);
  if (v >= 1) return v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return v.toFixed(4);
}

export function tone(v: number | null | undefined): 'up' | 'down' | 'flat' | 'none' {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'none';
  return v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
}

const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' });
const longDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

/** Times read in the owner's zone (PT), labelled. */
export function clock(iso: string | null | undefined): string {
  if (!iso) return NO_SIGNAL;
  const t = Date.parse(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return Number.isFinite(t) ? timeFmt.format(t) + ' PT' : NO_SIGNAL;
}

export function stamp(iso: string | null | undefined): string {
  if (!iso) return NO_SIGNAL;
  const t = Date.parse(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return Number.isFinite(t) ? dayFmt.format(t) + ', ' + timeFmt.format(t) + ' PT' : NO_SIGNAL;
}

export function dateLong(date: string): string {
  const t = Date.parse(date.slice(0, 10) + 'T12:00:00Z');
  return Number.isFinite(t) ? longDay.format(t) : date;
}

export function dateShort(date: string): string {
  const t = Date.parse(date.slice(0, 10) + 'T12:00:00Z');
  return Number.isFinite(t) ? shortDay.format(t) : date;
}

export function ago(iso: string | null | undefined, now: number): string {
  if (!iso) return NO_SIGNAL;
  const t = Date.parse(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  if (!Number.isFinite(t)) return NO_SIGNAL;
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return s + 's ago';
  const m = Math.round(s / 60);
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 48) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}

export function humanize(id: string | null | undefined): string {
  if (!id) return NO_SIGNAL;
  return id.replaceAll('_', ' ').replaceAll('-', ' ');
}
