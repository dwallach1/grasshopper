/**
 * A playback frame is one stored keyframe.
 * NAV, cash, equity, buying power, and prices are copied from that
 * observation or the previous one. They are never averaged with the next.
 */

import type {
  BookFrame,
  BookPrint,
  DailyLotPrint,
  DailyPrint,
  EpisodePrint,
  ExposurePrint,
  LotMarkPrint,
  PlaybackLot,
  PlaybackState,
  SpyPrint,
  Timeline,
  TracedNumber,
  VoiceLine,
} from './types';

export function stepIndex(unit: number, count: number): number {
  if (!Number.isFinite(unit)) throw new Error('Chronoscope scrub is not a finite unit');
  if (count <= 0) throw new Error('Chronoscope timeline is empty');
  if (count === 1) return 0;
  const clamped = Math.min(1, Math.max(0, unit));
  return Math.round(clamped * (count - 1));
}

function unitFor(index: number, count: number): number {
  if (count <= 1) return 0;
  return index / (count - 1);
}

function sameLot(lot: DailyLotPrint, episode: EpisodePrint): boolean {
  if (lot.episode_id && lot.episode_id === episode.row_id) return true;
  return lot.symbol !== '' && lot.symbol === (episode.symbol ?? '');
}

function dailyLot(rows: DailyPrint[], sessionDate: string, episode: EpisodePrint): DailyLotPrint | null {
  for (const day of rows) {
    if (day.session_date !== sessionDate) continue;
    const lot = day.lots.find((item) => sameLot(item, episode));
    if (lot) return lot;
  }
  return null;
}

function lotMark(rows: LotMarkPrint[], sessionDate: string, episode: EpisodePrint): LotMarkPrint | null {
  let bySymbol: LotMarkPrint | null = null;
  for (const row of rows) {
    if (row.session_date !== sessionDate) continue;
    if (row.episode_id && row.episode_id === episode.row_id) return row;
    if (row.symbol && row.symbol === episode.symbol) bySymbol = row;
  }
  return bySymbol;
}

function exposureFor(rows: ExposurePrint[], sessionDate: string, symbol: string | null): ExposurePrint | null {
  if (!symbol) return null;
  for (const row of rows) {
    if (row.session_date === sessionDate && row.symbol === symbol) return row;
  }
  return null;
}

function lotAt(
  episode: EpisodePrint,
  sessionDate: string,
  timeline: Timeline,
): PlaybackLot {
  const daily = dailyLot(timeline.daily_by_session, sessionDate, episode);
  const markRow = lotMark(timeline.lot_marks, sessionDate, episode);
  const exposure = exposureFor(timeline.exposures, sessionDate, episode.symbol);
  const mark: TracedNumber | null = markRow?.close ?? daily?.mark ?? exposure?.mark ?? null;
  const quantity = daily?.quantity ?? exposure?.quantity ?? episode.quantity;
  const line = daily?.line ?? episode.line;
  const average = exposure?.average_cost ?? episode.average_cost;
  return {
    episode_id: episode.row_id,
    symbol: episode.symbol,
    quantity,
    average_cost: average,
    mark,
    line,
    stage: daily?.stage ?? null,
    day_change_pct: markRow?.day_change_pct ?? null,
    mark_gap: mark === null,
  };
}

function dailyOnlyLot(lot: DailyLotPrint): PlaybackLot {
  return {
    episode_id: lot.episode_id ?? lot.symbol,
    symbol: lot.symbol,
    quantity: lot.quantity,
    average_cost: null,
    mark: lot.mark,
    line: lot.line,
    stage: lot.stage,
    day_change_pct: null,
    mark_gap: lot.mark === null,
  };
}

function openLots(timeline: Timeline, atMs: number, sessionDate: string): PlaybackLot[] {
  const lots: PlaybackLot[] = [];
  const seen = new Set<string>();
  for (const episode of timeline.episodes) {
    if (episode.opened_ms === null || episode.opened_ms > atMs) continue;
    if (episode.closed_ms !== null && episode.closed_ms <= atMs) continue;
    lots.push(lotAt(episode, sessionDate, timeline));
    seen.add(episode.row_id);
    if (episode.symbol) seen.add(episode.symbol);
  }
  for (const day of timeline.daily_by_session) {
    if (day.session_date !== sessionDate) continue;
    for (const lot of day.lots) {
      if (lot.episode_id && seen.has(lot.episode_id)) continue;
      if (seen.has(lot.symbol)) continue;
      lots.push(dailyOnlyLot(lot));
      seen.add(lot.symbol);
    }
  }
  return lots.sort((a, b) => (a.symbol ?? '').localeCompare(b.symbol ?? '') || a.episode_id.localeCompare(b.episode_id));
}

function departures(timeline: Timeline, atMs: number, sessionDate: string): PlaybackLot[] {
  const lots: PlaybackLot[] = [];
  for (const episode of timeline.episodes) {
    if (episode.closed_ms === null || episode.closed_ms !== atMs) continue;
    lots.push(lotAt(episode, sessionDate, timeline));
  }
  return lots;
}

function voiceAt(timeline: Timeline, index: number): VoiceLine | null {
  const cue = timeline.cues[index];
  if (!cue || cue.voice_index === null) return null;
  const event = timeline.events[cue.voice_index];
  if (!event || !event.ref || !event.text) return null;
  return {
    id: event.id,
    at: event.at,
    kind: event.text_kind,
    text: event.text,
    ref: event.ref,
    held: cue.voice_held,
  };
}

function frameAt(timeline: Timeline, index: number): BookFrame {
  const event = timeline.events[index];
  const cue = timeline.cues[index];
  if (!event || !cue) throw new Error(`Chronoscope frame ${index} is outside the timeline`);
  const print: BookPrint | null = cue.print_index === null ? null : timeline.prints[cue.print_index] ?? null;
  const spy: SpyPrint | null = cue.spy_index === null ? null : timeline.spy[cue.spy_index] ?? null;
  return {
    event,
    held: cue.held,
    playhead_session: event.session_date,
    book_gap: cue.book_gap,
    spy_gap: cue.spy_gap,
    nav: print ? print.nav : null,
    cash: print ? print.cash : null,
    equity: print ? print.equity : null,
    buying_power: print ? print.buying_power : null,
    spy: spy ? spy.close : null,
    voice: voiceAt(timeline, index),
    lots: openLots(timeline, event.at_ms, event.session_date),
    departures: departures(timeline, event.at_ms, event.session_date),
    milestones_here: timeline.milestones.filter((milestone) => milestone.event_id === event.id),
  };
}

export function playbackAt(timeline: Timeline, index: number): PlaybackState {
  if (!Number.isInteger(index)) throw new Error('Chronoscope frame index must be an integer');
  const frame = frameAt(timeline, index);
  return {
    ...frame,
    index,
    count: timeline.events.length,
    unit: unitFor(index, timeline.events.length),
  };
}

/** The keyframe of the latest stored book print. Its totals are that row, unblended. */
export function finalFrame(timeline: Timeline): PlaybackState | null {
  if (timeline.today_index < 0) return null;
  return playbackAt(timeline, timeline.today_index);
}
