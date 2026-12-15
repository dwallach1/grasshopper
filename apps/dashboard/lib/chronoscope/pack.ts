/**
 * Compact replay pack for the phone.
 * Session totals are copied from that session's stored book print.
 * A session inside the span with no print is a gap: its numbers are null.
 */

import { finalFrame, playbackAt } from './playback';
import { buildTimeline } from './timeline';
import type {
  ChronoscopeDocument,
  ChronoscopeEvent,
  Milestone,
  PlaybackLot,
  Timeline,
  TracedNumber,
} from './types';
import {
  CHRONOSCOPE_PLAY_MS,
  REPLAY_PACK_VERSION,
  REPLAY_TEXT_CAP,
} from './types';

export type ReplayEvent = {
  id: string;
  kind: ChronoscopeEvent['kind'];
  at: string;
  symbol: string | null;
  side: string | null;
  quantity: number | null;
  price: number | null;
  nav: number | null;
  cash: number | null;
  equity: number | null;
  buying_power: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  prev_close: number | null;
  day_change_pct: number | null;
  pnl: number | null;
  text: string | null;
  text_kind: string | null;
  clipped: boolean;
  table: string | null;
  row_id: string | null;
  column: string | null;
  observed_at: string | null;
  gap_reason: string | null;
};

export type ReplayLot = {
  episode_id: string;
  symbol: string | null;
  quantity: number | null;
  quantity_table: string | null;
  quantity_row_id: string | null;
  mark: number | null;
  mark_table: string | null;
  mark_row_id: string | null;
  line: number | null;
  line_table: string | null;
  line_row_id: string | null;
  mark_gap: boolean;
};

export type ReplaySession = {
  session_date: string;
  gap: boolean;
  gap_reason: string | null;
  spy_gap: boolean;
  nav: number | null;
  cash: number | null;
  equity: number | null;
  buying_power: number | null;
  nav_held: boolean;
  nav_table: string | null;
  nav_row_id: string | null;
  nav_observed_at: string | null;
  spy: number | null;
  spy_table: string | null;
  spy_row_id: string | null;
  nav_conflict: boolean;
  events: ReplayEvent[];
  lots: ReplayLot[];
};

export type ReplayToday = {
  session_date: string;
  observed_at: string;
  nav: number;
  cash: number | null;
  equity: number | null;
  buying_power: number | null;
  table: string;
  row_id: string;
  column: string;
  spy: number | null;
  spy_table: string | null;
  spy_row_id: string | null;
};

export type ReplayMilestone = {
  kind: Milestone['kind'];
  at: string;
  session_date: string;
  event_id: string;
  rows: { table: string; row_id: string; column: string; observed_at: string }[];
  nav: number | null;
  drawdown_pct: number | null;
  peak: number | null;
  trough: number | null;
  realized_pnl: number | null;
};

export type ReplayPack = {
  version: typeof REPLAY_PACK_VERSION;
  source: ChronoscopeDocument['source'];
  generated_at: string;
  play_ms: number;
  today: ReplayToday | null;
  milestones: ReplayMilestone[];
  sessions: ReplaySession[];
};

type ClippedText = {
  text: string | null;
  clipped: boolean;
};

function tracedValue(value: TracedNumber | null): number | null {
  return value ? value.value : null;
}

function clipText(text: string | null): ClippedText {
  if (text === null) return { text: null, clipped: false };
  if (text.length <= REPLAY_TEXT_CAP) return { text, clipped: false };
  return { text: text.slice(0, REPLAY_TEXT_CAP), clipped: true };
}

function packEvent(event: ChronoscopeEvent): ReplayEvent {
  const text = clipText(event.text);
  return {
    id: event.id,
    kind: event.kind,
    at: event.at,
    symbol: event.symbol,
    side: event.side,
    quantity: tracedValue(event.quantity),
    price: tracedValue(event.price),
    nav: tracedValue(event.nav),
    cash: tracedValue(event.cash),
    equity: tracedValue(event.equity),
    buying_power: tracedValue(event.buying_power),
    open: tracedValue(event.open),
    high: tracedValue(event.high),
    low: tracedValue(event.low),
    prev_close: tracedValue(event.prev_close),
    day_change_pct: tracedValue(event.day_change_pct),
    pnl: tracedValue(event.pnl),
    text: text.text,
    text_kind: event.text_kind,
    clipped: text.clipped,
    table: event.ref?.table ?? null,
    row_id: event.ref?.row_id ?? null,
    column: event.ref?.column ?? null,
    observed_at: event.ref?.observed_at ?? null,
    gap_reason: event.gap_reason,
  };
}

function packLot(lot: PlaybackLot): ReplayLot {
  return {
    episode_id: lot.episode_id,
    symbol: lot.symbol,
    quantity: tracedValue(lot.quantity),
    quantity_table: lot.quantity?.ref.table ?? null,
    quantity_row_id: lot.quantity?.ref.row_id ?? null,
    mark: tracedValue(lot.mark),
    mark_table: lot.mark?.ref.table ?? null,
    mark_row_id: lot.mark?.ref.row_id ?? null,
    line: tracedValue(lot.line),
    line_table: lot.line?.ref.table ?? null,
    line_row_id: lot.line?.ref.row_id ?? null,
    mark_gap: lot.mark_gap,
  };
}

function sessionDates(timeline: Timeline): string[] {
  const dates = new Set<string>();
  for (const event of timeline.events) dates.add(event.session_date);
  for (const date of timeline.gap_sessions) dates.add(date);
  for (const date of timeline.spy_gap_sessions) dates.add(date);
  for (const print of timeline.prints) dates.add(print.session_date);
  return [...dates].sort((a, b) => a.localeCompare(b));
}

function packSessions(timeline: Timeline): ReplaySession[] {
  const gaps = new Set(timeline.gap_sessions);
  const spyGaps = new Set(timeline.spy_gap_sessions);
  const conflictSessions = new Set(timeline.conflicts.map((row) => row.session_date));
  return sessionDates(timeline).map((sessionDate) => {
    const events = timeline.events.filter((event) => event.session_date === sessionDate);
    const last = events[events.length - 1];
    const frame = last ? playbackAt(timeline, timeline.events.indexOf(last)) : null;
    const prints = timeline.prints.filter((print) => print.session_date === sessionDate);
    const print = prints[prints.length - 1] ?? null;
    const spy = timeline.spy.find((row) => row.session_date === sessionDate) ?? null;
    const gap = gaps.has(sessionDate);
    return {
      session_date: sessionDate,
      gap,
      gap_reason: gap ? 'no account_snapshots or book_daily_state for this session' : null,
      spy_gap: spyGaps.has(sessionDate),
      nav: gap || !print ? null : print.nav.value,
      cash: gap || !print ? null : tracedValue(print.cash),
      equity: gap || !print ? null : tracedValue(print.equity),
      buying_power: gap || !print ? null : tracedValue(print.buying_power),
      nav_held: false,
      nav_table: gap || !print ? null : print.nav.ref.table,
      nav_row_id: gap || !print ? null : print.nav.ref.row_id,
      nav_observed_at: gap || !print ? null : print.nav.ref.observed_at,
      spy: spy ? spy.close.value : null,
      spy_table: spy ? spy.close.ref.table : null,
      spy_row_id: spy ? spy.close.ref.row_id : null,
      nav_conflict: conflictSessions.has(sessionDate),
      events: events.map(packEvent),
      lots: frame ? frame.lots.map(packLot) : [],
    };
  });
}

function packToday(timeline: Timeline): ReplayToday | null {
  const frame = finalFrame(timeline);
  if (!frame || !frame.nav) return null;
  return {
    session_date: frame.playhead_session,
    observed_at: frame.nav.ref.observed_at,
    nav: frame.nav.value,
    cash: tracedValue(frame.cash),
    equity: tracedValue(frame.equity),
    buying_power: tracedValue(frame.buying_power),
    table: frame.nav.ref.table,
    row_id: frame.nav.ref.row_id,
    column: frame.nav.ref.column,
    spy: tracedValue(frame.spy),
    spy_table: frame.spy?.ref.table ?? null,
    spy_row_id: frame.spy?.ref.row_id ?? null,
  };
}

function packMilestone(milestone: Milestone): ReplayMilestone {
  return {
    kind: milestone.kind,
    at: milestone.at,
    session_date: milestone.session_date,
    event_id: milestone.event_id,
    rows: milestone.rows.map((row) => ({
      table: row.table,
      row_id: row.row_id,
      column: row.column,
      observed_at: row.observed_at,
    })),
    nav: tracedValue(milestone.nav),
    drawdown_pct: milestone.drawdown_pct,
    peak: tracedValue(milestone.peak),
    trough: tracedValue(milestone.trough),
    realized_pnl: tracedValue(milestone.realized_pnl),
  };
}

export function buildReplayPack(document: ChronoscopeDocument): ReplayPack {
  const timeline = buildTimeline(document.ledger);
  return {
    version: REPLAY_PACK_VERSION,
    source: document.source,
    generated_at: document.generated_at,
    play_ms: CHRONOSCOPE_PLAY_MS,
    today: packToday(timeline),
    milestones: timeline.milestones.map(packMilestone),
    sessions: packSessions(timeline),
  };
}

export function replayPackJson(pack: ReplayPack): string {
  return JSON.stringify(pack);
}

export function replayPackJsonBytes(pack: ReplayPack): number {
  return new TextEncoder().encode(replayPackJson(pack)).byteLength;
}

export function sessionSampleJsonBytes(pack: ReplayPack, count: number): number {
  const sample = pack.sessions.slice(0, count);
  return new TextEncoder().encode(JSON.stringify(sample)).byteLength;
}
