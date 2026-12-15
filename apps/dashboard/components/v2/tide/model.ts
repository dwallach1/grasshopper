/**
 * The Tide, as data. Every session is one stored book_daily_state row; every
 * ripple is one stored trade_outcomes row on the session it closed; every word
 * is one stored agent_narration row. Nothing here interpolates a price.
 */

import * as z from 'zod';

import type { DayOne, RatchetStage, Traced, WaterlineInput, WaterlineStrand } from '../../../lib/desk-v2/types';

/** 45 s for the whole book at 1×, bible §4 M1 and WS5 acceptance. */
export const TIDE_PLAY_MS = 45_000;
export const TIDE_SPEEDS = [1, 2, 4] as const;
export type TideSpeed = (typeof TIDE_SPEEDS)[number];
/** Sessions per voice beat: about 2.9 s of reading time at 1×. */
export const VOICE_BEAT = 5;
export const VOICE_CAP = 180;

const RESTRICTED = /\bPLTR\b|palantir/i;

const Money = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  });
const Text = z.string().nullable().optional().transform((value) => value ?? null);
const Id = z.union([z.string(), z.number()]).transform((value) => String(value));

const LotRow = z.object({ id: Text, symbol: Text, qty: Money, mark: Money, line: Money, stage: Text });
const SessionRow = z.object({
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nav: Money,
  cash: Money,
  deployed_pct: Money,
  hwm: Money,
  drawdown_pct: Money,
  spy_close: Money,
  as_of: Text,
  open_lots: z.array(LotRow).nullable().transform((rows) => rows ?? []),
});
const OutcomeRow = z.object({ id: Id, instrument: Text, opened_at: Text, closed_at: Text, realized_pnl: Money, source_table: Text, source_id: Text });
const SpyRow = z.object({ session_date: z.string(), close: Money, fetched_at: Text });
const VoiceRow = z.object({ id: Id, ts: z.string(), kind: Text, text: Text, symbol: Text, source_table: Text, source_id: Text });
const LetterRow = z.object({ session_date: z.string(), body: Text, published_at: Text });
const TideHistorySchema = z.object({
  kind: z.string(),
  generated_at: z.string(),
  sessions: z.array(SessionRow),
  outcomes: z.array(OutcomeRow),
  spy: z.array(SpyRow),
  voice: z.array(VoiceRow),
  letters: z.array(LetterRow),
});

export type TideHistory = z.infer<typeof TideHistorySchema>;
export type HistoryLot = z.infer<typeof LotRow>;
export type HistorySession = z.infer<typeof SessionRow>;
export type HistoryVoice = z.infer<typeof VoiceRow>;

/** Stored history, checked once at the boundary. Null when it does not parse. */
export function parseTideHistory(text: string): TideHistory | null {
  try {
    // SAFETY: JSON.parse yields the wire document; TideHistorySchema rejects it before any field is read.
    const wire = JSON.parse(text) as unknown;
    const parsed = TideHistorySchema.safeParse(wire);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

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

const NY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Calendar day in New York (the session the close belongs to). */
export function nySession(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return NY.format(new Date(ms));
}

function finite(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function stageOf(value: string | null): RatchetStage | null {
  switch (value) {
    case 'none':
    case 'cost':
    case 'trail':
    case 'half_sold':
      return value;
    default:
      return null;
  }
}

function strandOf(lot: HistoryLot, session: HistorySession): WaterlineStrand | null {
  if (lot.symbol === null || RESTRICTED.test(lot.symbol)) return null;
  const distance = finite(lot.mark) && finite(lot.line) && lot.mark > 0 ? ((lot.mark - lot.line) / lot.mark) * 100 : null;
  const weight = finite(lot.mark) && finite(lot.qty) && finite(session.nav) && session.nav > 0 ? (lot.qty * lot.mark) / session.nav : null;
  const stage = stageOf(lot.stage);
  const rowId = 'quantanamo:' + session.session_date;
  const provenance: Traced<number> = {
    value: distance,
    source: 'book_daily_state',
    row_id: rowId,
    field: 'open_lots[' + lot.symbol + ']',
    observed_at: session.as_of,
    writer: null,
    missing_reason: distance === null ? 'line_or_mark_not_stored' : null,
  };
  return {
    symbol: lot.symbol,
    lotId: lot.id ?? lot.symbol + ':' + session.session_date,
    distancePct: distance,
    prevDistancePct: null,
    weight,
    stage,
    gateDays: null,
    earningsSeat: false,
    costPct: null,
    lockedProfit: false,
    provenance,
  };
}

/**
 * A session owns the words stored from its prior session's close until the next session's open.
 * The last stored session owns everything stored after its own close (the evening letter, lessons).
 */
function windowEndFor(dates: readonly string[], index: number): number {
  const next = dates[index + 1];
  if (next === undefined) return Number.POSITIVE_INFINITY;
  return Date.parse(next + 'T13:30:00Z');
}

type Clipped = { readonly text: string; readonly clipped: boolean };

function clip(text: string): Clipped {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= VOICE_CAP) return { text: clean, clipped: false };
  const cut = clean.slice(0, VOICE_CAP);
  const space = cut.lastIndexOf(' ');
  return { text: (space > 120 ? cut.slice(0, space) : cut).replace(/[,;:.\s]+$/, '') + '…', clipped: true };
}

function firstSentence(body: string): string {
  const match = body.match(/^.+?[.!?](?=\s|$)/);
  return (match ? match[0] : body).trim();
}

type TimedVoice = HistoryVoice & { readonly ms: number };

function pickVoice(rows: readonly TimedVoice[], closing: ReadonlySet<string>): TimedVoice | null {
  if (rows.length === 0) return null;
  const tied = rows.filter((row) => row.symbol !== null && closing.has(row.symbol));
  const pool = tied.length > 0 ? tied : rows.filter((row) => row.kind === 'lesson').length > 0 ? rows.filter((row) => row.kind === 'lesson') : rows;
  return pool.reduce((best, row) => (row.ms >= best.ms ? row : best));
}

export function buildTidePack(history: TideHistory): TidePack {
  const stored = [...history.sessions].sort((a, b) => (a.session_date < b.session_date ? -1 : a.session_date > b.session_date ? 1 : 0));
  const dates = stored.map((row) => row.session_date);

  // closes land on the first stored session on or after their New York day
  const maxAbs = history.outcomes.reduce((most, row) => (finite(row.realized_pnl) ? Math.max(most, Math.abs(row.realized_pnl)) : most), 0);
  const closesBy = new Map<number, TideClose[]>();
  let closesTotal = 0;
  for (const row of history.outcomes) {
    if (row.closed_at === null || !finite(row.realized_pnl) || row.instrument === null) continue;
    if (RESTRICTED.test(row.instrument)) continue;
    const day = nySession(row.closed_at);
    if (day === null) continue;
    const index = dates.findIndex((date) => date >= day);
    if (index < 0) continue;
    const size = maxAbs > 0 ? 10 + 46 * Math.sqrt(Math.abs(row.realized_pnl) / maxAbs) : 10;
    const list = closesBy.get(index) ?? [];
    list.push({
      id: row.id,
      symbol: row.instrument,
      pnl: row.realized_pnl,
      closedAt: new Date(Date.parse(row.closed_at)).toISOString(),
      size,
      ref: { table: 'trade_outcomes', row_id: row.id, column: 'realized_pnl', observed_at: row.closed_at },
    });
    closesBy.set(index, list);
    closesTotal += 1;
  }

  // SPY: the session's own stored close (book_daily_state.spy_close, else benchmark_closes)
  const bench = new Map<string, number>();
  for (const row of history.spy) if (finite(row.close)) bench.set(row.session_date, row.close);

  // voice beats
  const voiceRows = history.voice
    .filter((row) => row.text !== null && row.text.trim() !== '' && !RESTRICTED.test(row.text) && !(row.symbol !== null && RESTRICTED.test(row.symbol)))
    .map((row) => ({ ...row, ms: Date.parse(row.ts) }))
    .filter((row) => Number.isFinite(row.ms))
    .sort((a, b) => a.ms - b.ms);
  const toLine = (pick: TimedVoice): TideVoice => {
    const clipped = clip(pick.text ?? '');
    return {
      id: pick.id,
      at: new Date(pick.ms).toISOString(),
      kind: pick.kind,
      text: clipped.text,
      clipped: clipped.clipped,
      full: pick.text ?? '',
      ref: { table: pick.source_table ?? 'agent_narration', row_id: pick.source_id ?? pick.id, column: pick.source_table === 'research_lessons' ? 'summary' : 'text', observed_at: pick.ts },
      held: false,
    };
  };
  // One line per beat, sticky once shown. A session only ever shows rows stored by its own close.
  const windowEnd = (index: number) => windowEndFor(dates, index);
  const voiceAt: (TideVoice | null)[] = [];
  let beatLine: TideVoice | null = null;
  let carried: TideVoice | null = null;
  for (let index = 0; index < stored.length; index += 1) {
    const beatStart = index - (index % VOICE_BEAT);
    if (index === beatStart) {
      if (beatLine !== null) carried = beatLine;
      beatLine = null;
    }
    // the last stored session always speaks its own newest stored words, if it has any
    const lastSession = index === stored.length - 1;
    if (lastSession && index > 0) {
      const own = pickVoice(voiceRows.filter((row) => row.ms > windowEnd(index - 1)), new Set((closesBy.get(index) ?? []).map((close) => close.symbol)));
      if (own !== null) beatLine = toLine(own);
    }
    if (beatLine === null) {
      const from = beatStart === 0 ? Number.NEGATIVE_INFINITY : windowEndFor(dates, beatStart - 1);
      const to = windowEnd(index);
      const closing = new Set<string>();
      for (let at = beatStart; at <= index; at += 1) for (const close of closesBy.get(at) ?? []) closing.add(close.symbol);
      const pick = pickVoice(voiceRows.filter((row) => row.ms > from && row.ms <= to), closing);
      if (pick !== null) beatLine = toLine(pick);
    }
    voiceAt.push(beatLine ?? (carried === null ? null : { ...carried, held: true }));
  }
  const voiceFor = (index: number): TideVoice | null => voiceAt[index] ?? null;

  let peak: TidePeak | null = null;
  let spyBase: TidePack['spyBase'] = null;
  let spyThrough: string | null = null;
  const sessions: TideSession[] = stored.map((row, index) => {
    const ref: TideRef = { table: 'book_daily_state', row_id: 'quantanamo:' + row.session_date, column: 'nav', observed_at: row.as_of };
    if (finite(row.nav) && (peak === null || row.nav > peak.nav)) peak = { index, date: row.session_date, nav: row.nav, ref };
    const spy = finite(row.spy_close) && row.spy_close > 0 ? row.spy_close : bench.get(row.session_date) ?? null;
    if (spy !== null) {
      if (spyBase === null) spyBase = { index, close: spy };
      spyThrough = row.session_date;
    }
    const lots = row.open_lots.map((lot) => strandOf(lot, row)).filter((strand): strand is WaterlineStrand => strand !== null);
    const fromPeakPct = finite(row.nav) && finite(row.hwm) && row.hwm > 0 ? ((row.nav - row.hwm) / row.hwm) * 100 : null;
    return {
      index,
      date: row.session_date,
      nav: finite(row.nav) ? row.nav : null,
      hwm: finite(row.hwm) ? row.hwm : null,
      fromPeakPct,
      deployedPct: finite(row.deployed_pct) ? row.deployed_pct : null,
      spy,
      lots,
      closes: closesBy.get(index) ?? [],
      voice: voiceFor(index),
      ref,
    };
  });

  const letters = [...history.letters].filter((row) => row.body !== null && row.body.trim() !== '').sort((a, b) => (a.session_date < b.session_date ? 1 : -1));
  const letter = letters[0];
  const letterSentence: Traced<string> =
    letter === undefined || letter.body === null
      ? { value: null, source: 'daily_letter', row_id: null, field: 'body', observed_at: null, writer: null, missing_reason: 'not_stored' }
      : { value: firstSentence(letter.body), source: 'daily_letter', row_id: 'quantanamo:' + letter.session_date, field: 'body', observed_at: letter.published_at, writer: null, missing_reason: null };

  return { generatedAt: history.generated_at, sessions, peak, spyBase, spyThrough, closesTotal, letterSentence, playMs: TIDE_PLAY_MS };
}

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

/** The landing card's numbers, checked against lib/desk-v2's DayOne selectors. */
export type LandingCheck = { readonly nav: boolean; readonly peak: boolean; readonly peakSession: boolean };

export function landingMatches(pack: TidePack, dayOne: DayOne): LandingCheck {
  const last = pack.sessions[pack.sessions.length - 1];
  const cents = (value: number | null | undefined) => (finite(value) ? Math.round(value * 100) : NaN);
  return {
    nav: last !== undefined && cents(last.nav) === cents(dayOne.nav.value),
    peak: pack.peak !== null && cents(pack.peak.nav) === cents(dayOne.peak.value),
    peakSession: pack.peak !== null && pack.peak.date === dayOne.peakSession,
  };
}
