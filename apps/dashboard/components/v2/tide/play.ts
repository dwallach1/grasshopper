/**
 * The Tide's clock and pack types, without Zod: Tide.tsx and Shore.tsx import
 * this, so the parse schemas in model.ts stay out of the client bundle.
 */

import type { Traced, WaterlineInput } from '../../../lib/desk-v2/types';

/** 45 s for the whole book at 1×, bible §4 M1 and WS5 acceptance. */
export const TIDE_PLAY_MS = 45_000;
export const TIDE_SPEEDS = [1, 2, 4] as const;
export type TideSpeed = (typeof TIDE_SPEEDS)[number];

export type TideRef = { readonly table: string; readonly row_id: string; readonly column: string; readonly observed_at: string | null };

export type TideClose = {
  readonly id: string;
  readonly symbol: string;
  readonly pnl: number;
  readonly closedAt: string;
  /** Ring radius in CSS px, ∝ sqrt(|P/L|) against the largest stored close. */
  readonly size: number;
  readonly ref: TideRef;
};

export type TideVoice = {
  readonly id: string;
  readonly at: string;
  readonly kind: string | null;
  readonly text: string;
  readonly clipped: boolean;
  readonly full: string;
  readonly ref: TideRef;
  /** True when the beat had no row of its own and this line is from an earlier beat. */
  readonly held: boolean;
};

export type TideSession = {
  readonly index: number;
  readonly date: string;
  readonly nav: number | null;
  readonly hwm: number | null;
  /** Signed percent points from the stored HWM, −22.65 means 22.65% under. */
  readonly fromPeakPct: number | null;
  readonly deployedPct: number | null;
  /** SPY close stored for this exact session, else null. */
  readonly spy: number | null;
  readonly lots: WaterlineInput;
  readonly closes: readonly TideClose[];
  readonly voice: TideVoice | null;
  readonly ref: TideRef;
};

export type TidePeak = { readonly index: number; readonly date: string; readonly nav: number; readonly ref: TideRef };

export type TidePack = {
  readonly generatedAt: string;
  readonly sessions: readonly TideSession[];
  readonly peak: TidePeak | null;
  /** Session index of the first stored SPY close, for the ghost's base. */
  readonly spyBase: { readonly index: number; readonly close: number } | null;
  /** Last session that has a stored SPY close (label lag when it is not the last session). */
  readonly spyThrough: string | null;
  readonly closesTotal: number;
  readonly letterSentence: Traced<string>;
  readonly playMs: number;
};
/** Continuous playhead, 0 … count−1, for elapsed ms at a speed. Lands exactly on the last session at playMs/speed. */
export function playheadAt(elapsedMs: number, count: number, speed: TideSpeed = 1, playMs = TIDE_PLAY_MS): number {
  if (count <= 1) return 0;
  const span = playMs / speed;
  const unit = Math.min(1, Math.max(0, elapsedMs / span));
  return unit * (count - 1);
}

/** Stored session shown at a playhead: the last session the playhead has reached. */
export function sessionAt(playhead: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor(playhead + 1e-9)));
}

/** Elapsed ms that puts the playhead on a session, so play resumes from there. */
export function elapsedFor(index: number, count: number, speed: TideSpeed = 1, playMs = TIDE_PLAY_MS): number {
  if (count <= 1) return 0;
  return (Math.min(count - 1, Math.max(0, index)) / (count - 1)) * (playMs / speed);
}

/** Deep link: exact stored session, else the last stored session before that day, else null. */
export function sessionForDate(pack: TidePack, date: string | null): number | null {
  if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  let found: number | null = null;
  for (const session of pack.sessions) if (session.date <= date) found = session.index;
  return found;
}

/** SPY as a ghost NAV: the book's own NAV on the base session, scaled by SPY's stored closes. */
export function spyGhost(pack: TidePack, index: number): number | null {
  const base = pack.spyBase;
  const session = pack.sessions[index];
  const start = base === null ? undefined : pack.sessions[base.index];
  if (base === null || session === undefined || session.spy === null || start === undefined || start.nav === null) return null;
  return start.nav * (session.spy / base.close);
}

/** Book and SPY returns over the same dates, through the last session at or before index that has both. */
export type SameDates = { readonly through: string; readonly book: number; readonly spy: number; readonly lag: boolean };

export function sameDates(pack: TidePack, index: number): SameDates | null {
  const base = pack.spyBase;
  if (base === null || index < base.index) return null;
  const start = pack.sessions[base.index];
  if (start === undefined || start.nav === null) return null;
  for (let at = index; at >= base.index; at -= 1) {
    const session = pack.sessions[at];
    if (session !== undefined && session.spy !== null && session.nav !== null) {
      return { through: session.date, book: session.nav / start.nav - 1, spy: session.spy / base.close - 1, lag: at !== index };
    }
  }
  return null;
}
