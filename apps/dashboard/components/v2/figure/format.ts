import { formatUsd } from '../../../lib/money-units';

const MINUS = '−';

/** Sign glyph plus a dollar amount. Losses are not a second hue by themselves. */
export function signedMoney(value: number): string {
  const body = formatUsd(Math.abs(value));
  if (value < 0) return `${MINUS}${body}`;
  if (value > 0) return `+${body}`;
  return body;
}

export function unsignedMoney(value: number): string {
  return formatUsd(value);
}

export function signedPercent(value: number, digits = 2): string {
  const body = Math.abs(value).toFixed(digits);
  if (value < 0) return `${MINUS}${body}%`;
  if (value > 0) return `+${body}%`;
  return `${body}%`;
}

export function plainPercent(value: number, digits = 2): string {
  return `${Math.abs(value).toFixed(digits)}%`;
}

export function plainPercentTrimmed(value: number, digits = 2): string {
  return Math.abs(value).toFixed(digits);
}

const PACIFIC = 'America/Los_Angeles';

export function pacificClock(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
  }).format(new Date(iso));
}

export function pacificStamp(iso: string): string {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
  }).format(new Date(iso));
  return `${formatted.replace(',', '')} PT`;
}

/** Calendar date as stored (YYYY-MM-DD), labeled in Pacific without shifting the day. */
export function pacificDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map((part) => Number(part));
  const noonUtc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 20);
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(noonUtc));
  return formatted.replace(',', '');
}

export function lightAgeLabel(fromIso: string, toIso: string): string {
  const minutes = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000));
  if (minutes < 90) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return `${hours}h`;
  return `${hours}h ${rest}m`;
}
