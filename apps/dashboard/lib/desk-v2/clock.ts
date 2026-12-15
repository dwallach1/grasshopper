import { usEquitySession, type UsEquitySession } from '@quantanamo/contracts/market-calendar';

import type { MarketState } from './types';

const PT = 'America/Los_Angeles';
const ET = 'America/New_York';
const STALE_MS = 15 * 60 * 1000;

const ptClock = new Intl.DateTimeFormat('en-US', {
  timeZone: PT,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const ptStamp = new Intl.DateTimeFormat('en-US', {
  timeZone: PT,
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const utcDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  weekday: 'short',
});

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((item) => item.type === type)?.value ?? '';
}

export function instantMs(iso: string | null): number | null {
  if (iso === null || iso === '') return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return ms;
}

const ptWhen = new Intl.DateTimeFormat('en-US', {
  timeZone: PT,
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "Dec 14, 4:16 PM PT". Null when the instant does not parse. */
export function formatPtWhen(iso: string | null): string | null {
  const ms = instantMs(iso);
  if (ms === null) return null;
  const parts = ptWhen.formatToParts(new Date(ms));
  const month = part(parts, 'month');
  const day = part(parts, 'day');
  const hour = part(parts, 'hour');
  const minute = part(parts, 'minute');
  const period = part(parts, 'dayPeriod');
  if (month === '' || day === '' || hour === '' || minute === '' || period === '') return null;
  return `${month} ${day}, ${hour}:${minute} ${period} PT`;
}

/** "4:23 PM" in America/Los_Angeles. Null when the instant does not parse. */
export function formatPtClock(iso: string | null): string | null {
  const ms = instantMs(iso);
  if (ms === null) return null;
  const parts = ptClock.formatToParts(new Date(ms));
  const hour = part(parts, 'hour');
  const minute = part(parts, 'minute');
  const period = part(parts, 'dayPeriod');
  if (hour === '' || minute === '' || period === '') return null;
  return `${hour}:${minute} ${period}`;
}

/** "Dec 11" from a session date. The date is read in UTC so it cannot slip a day. */
export function formatSessionDay(sessionDate: string | null): string | null {
  if (sessionDate === null || !/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return null;
  const ms = Date.parse(`${sessionDate}T12:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  const parts = utcDay.formatToParts(new Date(ms));
  const month = part(parts, 'month');
  const day = part(parts, 'day');
  if (month === '' || day === '') return null;
  return `${month} ${day}`;
}

export function formatSessionWeekday(sessionDate: string | null): string | null {
  if (sessionDate === null || !/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return null;
  const ms = Date.parse(`${sessionDate}T12:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  const parts = utcDay.formatToParts(new Date(ms));
  const weekday = part(parts, 'weekday');
  return weekday === '' ? null : weekday;
}

export function calendarDaysBetween(from: string, to: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

export function addSessionDays(sessionDate: string, days: number): string | null {
  const ms = Date.parse(`${sessionDate}T12:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

function minutesInZone(ms: number, timeZone: string): number | null {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const hour = Number(part(parts, 'hour'));
  const minute = Number(part(parts, 'minute'));
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return hour * 60 + minute;
}

/** Instant of an America/New_York clock time on a session date. */
export function etClockMs(sessionDate: string, minutes: number): number | null {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const guess = Date.parse(
    `${sessionDate}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`,
  );
  if (!Number.isFinite(guess)) return null;
  const got = minutesInZone(guess, ET);
  if (got === null) return null;
  let delta = minutes - got;
  if (delta > 12 * 60) delta -= 24 * 60;
  if (delta < -12 * 60) delta += 24 * 60;
  return guess + delta * 60_000;
}

/** "Mon 1:00 PM PT". */
export function formatPtStamp(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const parts = ptStamp.formatToParts(new Date(ms));
  const weekday = part(parts, 'weekday');
  const hour = part(parts, 'hour');
  const minute = part(parts, 'minute');
  const period = part(parts, 'dayPeriod');
  if (weekday === '' || hour === '' || minute === '' || period === '') return null;
  return `${weekday} ${hour}:${minute} ${period} PT`;
}

export function lightAge(fromMs: number, nowMs: number): string | null {
  if (!Number.isFinite(fromMs) || !Number.isFinite(nowMs)) return null;
  const elapsed = Math.max(0, nowMs - fromMs);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return `${Math.floor(elapsed / 1000)}s`;
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return `${hours}h`;
  return `${hours}h ${rest}m`;
}

function probeSession(sessionDate: string): UsEquitySession | null {
  const ms = Date.parse(`${sessionDate}T17:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  return usEquitySession(ms);
}

function previousClose(session: UsEquitySession): { date: string; closeMinutes: number } | null {
  if (session.status === 'closed' && session.closeMinutes !== null) {
    return { date: session.date, closeMinutes: session.closeMinutes };
  }
  let date = session.date;
  for (let step = 0; step < 12; step += 1) {
    const prior = addSessionDays(date, -1);
    if (prior === null) return null;
    date = prior;
    const probed = probeSession(date);
    if (probed === null) return null;
    if (probed.closeMinutes !== null && probed.status !== 'holiday' && probed.status !== 'weekend') {
      return { date, closeMinutes: probed.closeMinutes };
    }
  }
  return null;
}

function nextOpenSentence(session: UsEquitySession): string {
  if (session.status === 'pre_open') {
    const weekday = formatSessionWeekday(session.date);
    return weekday === null ? 'Closed' : `Closed · opens ${weekday} 6:30 AM PT`;
  }
  let date = session.date;
  for (let step = 0; step < 12; step += 1) {
    const next = addSessionDays(date, 1);
    if (next === null) return 'Closed';
    date = next;
    const probed = probeSession(date);
    if (probed !== null && probed.status === 'open') {
      const weekday = formatSessionWeekday(date);
      return weekday === null ? 'Closed' : `Closed · opens ${weekday} 6:30 AM PT`;
    }
  }
  return 'Closed';
}

/** Official close of a session date, or null when that date is not a trading day. */
export function sessionCloseMs(sessionDate: string): number | null {
  const probed = probeSession(sessionDate);
  if (probed === null || probed.closeMinutes === null) return null;
  if (probed.status === 'holiday' || probed.status === 'weekend') return null;
  return etClockMs(sessionDate, probed.closeMinutes);
}

export function readMarket(nowIso: string, observedAt: string | null): MarketState {
  const nowMs = instantMs(nowIso);
  const observedMs = instantMs(observedAt);
  const age = nowMs !== null && observedMs !== null ? lightAge(observedMs, nowMs) : null;
  if (nowMs === null) {
    return {
      status: 'closed',
      sentence: 'Market session not stored',
      asOfLabel: 'no signal',
      stale: false,
      lightAge: age,
    };
  }
  const session = usEquitySession(nowMs);
  if (session.status === 'open') {
    const stale = observedMs === null || nowMs - observedMs > STALE_MS;
    const asOfLabel = stale
      ? (age === null ? 'light age no signal' : `light age ${age}`)
      : (formatPtClock(observedAt) === null ? 'session open' : `as of ${formatPtClock(observedAt)} PT`);
    return {
      status: 'open',
      sentence: 'Market open',
      asOfLabel,
      stale,
      lightAge: age,
    };
  }
  const close = previousClose(session);
  const closeMs = close === null ? null : etClockMs(close.date, close.closeMinutes);
  const closeLabel = closeMs === null ? null : formatPtStamp(closeMs);
  const status = session.status === 'pre_open' ? 'pre_open' : session.status;
  return {
    status,
    sentence: nextOpenSentence(session),
    asOfLabel: closeLabel === null ? 'no signal' : `as of close ${closeLabel}`,
    stale: false,
    lightAge: age,
  };
}
