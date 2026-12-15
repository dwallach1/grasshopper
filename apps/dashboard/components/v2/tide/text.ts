import { formatUsd } from '../../../lib/money-units';

const MINUS = '−';

export function money(value: number): string {
  return formatUsd(value);
}

export function signedPct(fraction: number, digits = 2): string {
  const points = fraction * 100;
  const body = Math.abs(points).toFixed(digits) + '%';
  if (Number(Math.abs(points).toFixed(digits)) === 0) return body;
  return (points < 0 ? MINUS : '+') + body;
}

export function signedPoints(points: number, digits = 2): string {
  return signedPct(points / 100, digits);
}

export function signedMoney(value: number): string {
  const body = formatUsd(Math.abs(value));
  if (Math.round(Math.abs(value) * 100) === 0) return body;
  return (value < 0 ? MINUS : '+') + body;
}

function utcNoon(date: string): Date {
  return new Date(date + 'T12:00:00Z');
}

/** "Tue Sep 8" for a stored session date, without shifting the calendar day. */
export function sessionDay(date: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
    .format(utcNoon(date))
    .replace(',', '');
}

/** "Tuesday, September 8, 2026". */
export function sessionLong(date: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(utcNoon(date));
}

/** "Fri Sep 4, 1:12 PM PT" for a stored instant. */
export function pacific(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'no signal';
  return (
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
      .format(new Date(ms))
      .replace(/,(?=[^,]*,)/, '') + ' PT'
  );
}
