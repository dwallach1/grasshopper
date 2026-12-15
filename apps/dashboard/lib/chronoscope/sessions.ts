import { usEquitySession } from '@quantanamo/contracts/market-calendar';

import { nyDateKey } from '../ny-date';

const DAY_MS = 86_400_000;

/** Noon UTC sits inside the NYSE core session on a regular or early-close day. */
export function isTradingDay(sessionDate: string): boolean {
  const ms = Date.parse(`${sessionDate}T16:00:00Z`);
  if (!Number.isFinite(ms)) return false;
  return usEquitySession(ms).status === 'open';
}

/** Official-close placement, same instant the desk curve uses for a session date. */
export function sessionCloseIso(sessionDate: string): string {
  return `${sessionDate}T21:00:00.000Z`;
}

export function sessionOf(iso: string): string {
  return nyDateKey(iso);
}

export function instantMs(iso: string): number | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return ms;
}

export function eachCalendarDate(start: string, end: string): string[] {
  const dates: string[] = [];
  let cursor = Date.parse(`${start}T12:00:00Z`);
  const last = Date.parse(`${end}T12:00:00Z`);
  if (!Number.isFinite(cursor) || !Number.isFinite(last) || cursor > last) return dates;
  while (cursor <= last) {
    dates.push(nyDateKey(new Date(cursor).toISOString()));
    cursor += DAY_MS;
  }
  return dates;
}

export function tradingDaysBetween(start: string, end: string): string[] {
  return eachCalendarDate(start, end).filter((date) => isTradingDay(date));
}
