import { buildLots, mergeVoice, missing, traced } from '../../../lib/desk-v2';
import type { DeskBundle } from '../../../lib/desk-v2';
import type { FillRecord } from '../../../lib/desk-v2/parse';
import type { LotModel, RatchetStage, Traced, VoiceRow } from '../../../lib/desk-v2/types';
import { isForbiddenTradeSymbol } from '../../../lib/desk-v2/voice-guard';
import type { LotExtras, LotSnapshot, RawDecision, RawPosition, RawThesis } from './snapshot';

/**
 * The lot page view-model. Everything here is a stored value from the desk
 * snapshot (lib/desk-v2) or the read-only extras fixture (theses, decisions,
 * decision_session_marks). The only arithmetic is the stated rule applied to a
 * stored number: distance = (price − line) / price, and the ratchet triggers
 * cost × 1.08 / 1.12 / 1.20 with the trail at 93% of the stored high.
 */

export const RATCHET = { cost: 0.08, trail: 0.12, half: 0.2, trailKeep: 0.93 } as const;

export type HistoryPoint = {
  readonly session: string;
  readonly close: Traced<number>;
  readonly low: Traced<number>;
  /** Close to that session's line, percent points (lot_daily_marks.distance_to_stop_pct). */
  readonly distance: Traced<number>;
  /** The session low and high measured against the same session line. Null when the line or bar is missing. */
  readonly lowDistance: number | null;
  readonly highDistance: number | null;
  readonly line: Traced<number>;
  readonly stage: RatchetStage | null;
  /** True when this session's stored line differs from the previous stored line. */
  readonly lineMoved: boolean;
};

export type StepState = 'done' | 'live' | 'ahead' | 'no_signal';

export type RatchetStep = {
  readonly id: 'line' | 'cost' | 'trail' | 'half';
  readonly title: string;
  readonly rule: string;
  readonly state: StepState;
  /** Price where the step triggers (cost × 1.08 and so on). The first step is the stored line while it is in force; null once the ratchet has replaced it. */
  readonly price: Traced<number> | null;
  /** Percent from cost where the step triggers. Null for the line step. */
  readonly fromCostPct: number | null;
};

export type LotFill = {
  readonly id: string;
  readonly at: string;
  readonly side: string;
  readonly quantity: Traced<number>;
  readonly price: Traced<number>;
};

export type GhostMark = { readonly sessions: number; readonly session: string; readonly close: Traced<number> };

export type LotPass = {
  readonly id: string;
  readonly at: string;
  readonly reason: Traced<string>;
  readonly price: Traced<number>;
  readonly marks: readonly GhostMark[];
  readonly counterfactual: Traced<number>;
};

export type EarningsView = {
  /** Next unreported report date for this lot, if stored. */
  readonly next: Traced<string>;
  readonly nextTiming: string | null;
  /** Latest reported date for this lot, if stored. */
  readonly last: Traced<string>;
  readonly lastTiming: string | null;
};

export type OpenLotPage = {
  readonly state: 'open';
  readonly symbol: string;
  readonly lotId: string;
  readonly lot: LotModel;
  readonly openedAt: Traced<string>;
  readonly entryCost: Traced<number>;
  readonly thesisName: Traced<string>;
  readonly thesisId: string | null;
  readonly entryReason: Traced<string>;
  readonly lineReason: Traced<string>;
  readonly lineKind: Traced<string>;
  readonly falsifier: Traced<string>;
  readonly highWater: Traced<number>;
  /** Live distance from the book mark to the live line, percent points; null when either is missing. */
  readonly liveDistance: Traced<number>;
  readonly history: readonly HistoryPoint[];
  readonly ratchet: readonly RatchetStep[];
  readonly fills: readonly LotFill[];
  readonly words: readonly VoiceRow[];
  readonly passes: readonly LotPass[];
  readonly earnings: EarningsView;
};

export type ClosedLotPage = {
  readonly state: 'closed';
  readonly symbol: string;
  readonly lotId: string;
  readonly openedAt: Traced<string>;
  readonly closedAt: Traced<string>;
  readonly thesisName: Traced<string>;
  readonly history: readonly HistoryPoint[];
  readonly fills: readonly LotFill[];
  readonly words: readonly VoiceRow[];
};

export type LotPage = OpenLotPage | ClosedLotPage;

const STAGES: readonly RatchetStage[] = ['none', 'cost', 'trail', 'half_sold'];

function pctAbove(price: number | null, line: number | null): number | null {
  if (price === null || line === null || price === 0) return null;
  return ((price - line) / price) * 100;
}

function optional<T>(value: T | null, source: string, rowId: string | null, field: string, at: string | null): Traced<T> {
  return value === null ? missing<T>(source, field, 'not_stored') : traced(value, source, rowId, field, at, null);
}

function iso(value: string | null): string | null {
  if (value === null) return null;
  const normal = (value.includes('T') ? value : value.replace(' ', 'T')).replace(/([+-]\d\d)$/, '$1:00');
  const parsed = Date.parse(normal);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function ms(value: string | null): number | null {
  const at = iso(value);
  return at === null ? null : Date.parse(at);
}

export function historyOf(bundle: DeskBundle, snap: LotSnapshot, lotId: string): HistoryPoint[] {
  const bars = new Map<string, { high: number | null; low: number | null }>();
  for (const bar of snap.bars) {
    if (bar.lotId === lotId) bars.set(bar.sessionDate, bar);
  }
  const marks = bundle.lotMarks.filter((mark) => mark.lotId === lotId).sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
  let priorLine: number | null = null;
  const out: HistoryPoint[] = [];
  for (const mark of marks) {
    const bar = bars.get(mark.sessionDate);
    const low = bar?.low ?? null;
    const high = bar?.high ?? null;
    const line = mark.linePrice;
    const moved = line !== null && priorLine !== null && Math.abs(line - priorLine) > 1e-6;
    if (line !== null) priorLine = line;
    const at = mark.sessionDate;
    out.push({
      session: at,
      close: optional(mark.close, mark.table, lotId, 'close', at),
      low: optional(low, mark.table, lotId, 'low', at),
      distance: optional(mark.distancePct, mark.table, lotId, 'distance_to_stop_pct', at),
      lowDistance: pctAbove(low, line),
      highDistance: pctAbove(high, line),
      line: optional(line, mark.table, lotId, 'line_price', at),
      stage: mark.stage,
      lineMoved: moved,
    });
  }
  return out;
}

/** Fills and voice for this lot start after the previous sell of the same symbol (else 21 days before entry). */
function lowerBound(fills: readonly FillRecord[], symbol: string, openedMs: number | null): number | null {
  if (openedMs === null) return null;
  let bound = openedMs - 21 * 86_400_000;
  for (const fill of fills) {
    if (fill.symbol !== symbol || fill.side !== 'sell') continue;
    const at = ms(fill.at);
    if (at !== null && at < openedMs && at > bound) bound = at + 1;
  }
  return bound;
}

function fillsOf(bundle: DeskBundle, symbol: string, from: number | null, to: number | null): LotFill[] {
  return bundle.fills
    .filter((fill) => {
      if (fill.symbol !== symbol) return false;
      const at = ms(fill.at);
      if (at === null) return false;
      if (from !== null && at < from) return false;
      if (to !== null && at > to) return false;
      return true;
    })
    .sort((a, b) => (ms(a.at) ?? 0) - (ms(b.at) ?? 0))
    .map((fill) => ({
      id: fill.id,
      at: fill.at,
      side: fill.side,
      quantity: optional(fill.quantity, 'fill_log', fill.id, 'quantity', fill.at),
      price: optional(fill.price, 'fill_log', fill.id, 'price', fill.at),
    }));
}

function wordsOf(bundle: DeskBundle, symbol: string, from: number | null, to: number | null): VoiceRow[] {
  return mergeVoice(bundle).filter((row) => {
    if (row.symbol !== symbol) return false;
    const at = ms(row.at);
    if (at === null) return false;
    if (from !== null && at < from) return false;
    if (to !== null && at > to) return false;
    return true;
  });
}

function thesisFor(extras: LotExtras, thesisId: string | null): RawThesis | null {
  if (thesisId === null) return null;
  return extras.theses.find((row) => row.id === thesisId) ?? null;
}

function entryDecision(extras: LotExtras, symbol: string, openedMs: number | null): RawDecision | null {
  if (openedMs === null) return null;
  let best: RawDecision | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const row of extras.decisions) {
    if (row.instrument !== symbol || row.decision !== 'enter') continue;
    const at = ms(row.decidedAt);
    if (at === null) continue;
    const gap = Math.abs(at - openedMs);
    if (gap <= 15 * 60_000 && gap < bestGap) {
      best = row;
      bestGap = gap;
    }
  }
  return best;
}

function passesOf(extras: LotExtras, symbol: string, from: number | null, to: number | null): LotPass[] {
  const out: LotPass[] = [];
  for (const row of extras.decisions) {
    if (row.instrument !== symbol || row.decision !== 'skip') continue;
    const at = iso(row.decidedAt);
    const atMs = at === null ? null : Date.parse(at);
    if (at === null || atMs === null) continue;
    if (from !== null && atMs < from) continue;
    if (to !== null && atMs > to) continue;
    const marks: GhostMark[] = extras.sessionMarks
      .filter((mark) => mark.decisionId === row.id && mark.sessions !== null && mark.sessionDate !== null)
      .map((mark) => ({
        sessions: mark.sessions ?? 0,
        session: mark.sessionDate ?? '',
        close: optional(mark.close, 'decision_session_marks', row.id + ':' + String(mark.sessions), 'close', mark.sessionDate),
      }))
      .sort((a, b) => a.sessions - b.sessions);
    out.push({
      id: row.id,
      at,
      reason: optional(row.passReason ?? row.reason, 'decision_candidates', row.id, 'pass_reason', at),
      price: optional(row.bookPrice, 'decision_candidates', row.id, 'book_price', at),
      marks,
      counterfactual: optional(row.counterfactual, 'decision_candidates', row.id, 'counterfactual_pnl', at),
    });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

function earningsOf(snap: LotSnapshot, bundle: DeskBundle, lotId: string, session: string | null): EarningsView {
  const timing = new Map<string, string>();
  for (const row of snap.reports) {
    if (row.lotId === lotId && row.timing !== null) timing.set(row.reportDate, row.timing);
  }
  let next: string | null = null;
  let last: string | null = null;
  for (const row of bundle.earnings) {
    if (row.lotId !== lotId || row.reportDate === null) continue;
    if (row.reported === true) {
      if (last === null || row.reportDate > last) last = row.reportDate;
    } else if (session === null || row.reportDate > session) {
      if (next === null || row.reportDate < next) next = row.reportDate;
    }
  }
  return {
    next: optional(next, 'earnings', lotId, 'report_date', next),
    nextTiming: next === null ? null : timing.get(next) ?? null,
    last: optional(last, 'earnings', lotId, 'report_date', last),
    lastTiming: last === null ? null : timing.get(last) ?? null,
  };
}

/** Exit plan, from the stored stage and the stored cost. Which step is live comes from the ledger, never from price. */
export function ratchetOf(stage: RatchetStage | null, cost: number | null, line: Traced<number>, highWater: number | null, lotId: string): RatchetStep[] {
  const trigger = (factor: number, field: string): Traced<number> =>
    cost === null ? missing<number>('position_episodes', 'average_cost', 'not_stored') : traced(cost * (1 + factor), 'position_episodes', lotId, field, null, null);
  const trail: Traced<number> = highWater === null
    ? trigger(RATCHET.trail, 'average_cost × 1.12')
    : traced(highWater * RATCHET.trailKeep, 'lot_risk_state', lotId, 'high_water_price × 0.93', null, null);
  const order = stage === null ? -1 : STAGES.indexOf(stage);
  const state = (index: number): StepState => {
    if (order < 0) return 'no_signal';
    if (index < order) return 'done';
    if (index === order) return 'live';
    return 'ahead';
  };
  return [
    { id: 'line', title: 'Structural line', rule: order > 0 ? 'Replaced by the ratchet' : 'Exit the whole lot at the line', state: state(0), price: order > 0 ? null : line, fromCostPct: null },
    { id: 'cost', title: 'Line to cost', rule: 'At +8%, the line moves up to cost', state: state(1), price: trigger(RATCHET.cost, 'average_cost × 1.08'), fromCostPct: 8 },
    { id: 'trail', title: 'Trail', rule: 'From +12%, the line trails 93% of the high', state: state(2), price: stage === 'trail' || stage === 'half_sold' ? trail : trigger(RATCHET.trail, 'average_cost × 1.12'), fromCostPct: 12 },
    { id: 'half', title: 'Sell half', rule: 'At +20%, sell half and keep trailing', state: state(3), price: trigger(RATCHET.half, 'average_cost × 1.20'), fromCostPct: 20 },
  ];
}

export function buildLotPage(bundle: DeskBundle, snap: LotSnapshot, extras: LotExtras, symbolParam: string): LotPage | null {
  const symbol = symbolParam.toUpperCase();
  if (isForbiddenTradeSymbol(symbol) || !/^[A-Z.]{1,8}$/.test(symbol)) return null;
  const open = buildLots(bundle).find((lot) => lot.symbol === symbol);
  if (open !== undefined) return openPage(bundle, snap, extras, open);
  const closed = snap.positions
    .filter((row) => row.symbol === symbol && row.status === 'closed')
    .sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''))[0];
  if (closed === undefined) return null;
  return closedPage(bundle, snap, extras, closed);
}

function openPage(bundle: DeskBundle, snap: LotSnapshot, extras: LotExtras, lot: LotModel): OpenLotPage {
  const row = snap.positions.find((item) => item.id === lot.lotId) ?? null;
  const openedAt = iso(row?.openedAt ?? null);
  const openedMs = openedAt === null ? null : Date.parse(openedAt);
  const from = lowerBound(bundle.fills, lot.symbol, openedMs);
  const thesisId = row?.thesisId ?? null;
  const thesis = thesisFor(extras, thesisId);
  const decision = entryDecision(extras, lot.symbol, openedMs);
  const risk = snap.risk.find((item) => item.lotId === lot.lotId) ?? null;
  const riskAt = risk?.changedAt ?? null;
  const highWater = risk?.highWater ?? null;
  const cost = row?.averageCost ?? null;
  const history = historyOf(bundle, snap, lot.lotId);
  const session = history.at(-1)?.session ?? null;
  const liveDistance = pctAbove(lot.mark.value, lot.liveLine.value);
  const decisionId = decision?.id ?? null;
  return {
    state: 'open',
    symbol: lot.symbol,
    lotId: lot.lotId,
    lot,
    openedAt: optional(openedAt, 'position_episodes', lot.lotId, 'opened_at', openedAt),
    entryCost: optional(cost, 'position_episodes', lot.lotId, 'average_cost', openedAt),
    thesisName: optional(thesis?.name ?? null, 'theses', thesisId, 'name', thesis?.updatedAt ?? null),
    thesisId,
    entryReason: optional(decision?.reason ?? null, 'decision_candidates', decisionId, 'reason', iso(decision?.decidedAt ?? null)),
    lineReason: optional(row?.invalidationNote ?? null, 'position_episodes', lot.lotId, 'invalidation_note', null),
    lineKind: optional(risk?.lineReason ?? null, 'lot_risk_state', lot.lotId, 'line_reason', riskAt),
    falsifier: optional(thesis?.falsifier ?? null, 'theses', thesisId, 'falsifier', thesis?.updatedAt ?? null),
    highWater: optional(highWater, 'lot_risk_state', lot.lotId, 'high_water_price', riskAt),
    liveDistance: liveDistance === null
      ? missing<number>('lot_risk_state', 'line_price', 'not_stored')
      : traced(liveDistance, 'book · lot_risk_state', lot.lotId, '(mark − line_price) / mark', riskAt, null),
    history,
    ratchet: ratchetOf(lot.stage.value, cost, lot.line, highWater, lot.lotId),
    fills: fillsOf(bundle, lot.symbol, from, null),
    words: wordsOf(bundle, lot.symbol, from, null),
    passes: passesOf(extras, lot.symbol, from, null),
    earnings: earningsOf(snap, bundle, lot.lotId, session),
  };
}

function closedPage(bundle: DeskBundle, snap: LotSnapshot, extras: LotExtras, row: RawPosition): ClosedLotPage {
  const openedAt = iso(row.openedAt);
  const closedAt = iso(row.closedAt);
  const openedMs = openedAt === null ? null : Date.parse(openedAt);
  const closedMs = closedAt === null ? null : Date.parse(closedAt) + 60_000;
  const from = lowerBound(bundle.fills, row.symbol, openedMs);
  const thesis = thesisFor(extras, row.thesisId);
  return {
    state: 'closed',
    symbol: row.symbol,
    lotId: row.id,
    openedAt: optional(openedAt, 'position_episodes', row.id, 'opened_at', openedAt),
    closedAt: optional(closedAt, 'position_episodes', row.id, 'closed_at', closedAt),
    thesisName: optional(thesis?.name ?? null, 'theses', row.thesisId, 'name', null),
    history: historyOf(bundle, snap, row.id),
    fills: fillsOf(bundle, row.symbol, from, closedMs),
    words: wordsOf(bundle, row.symbol, from, closedMs),
  };
}

/** Symbols the static export prebuilds: open lots and closed history. Never PLTR. */
export function lotSymbols(bundle: DeskBundle, snap: LotSnapshot): string[] {
  const out = new Set<string>();
  for (const lot of buildLots(bundle)) out.add(lot.symbol);
  for (const row of snap.positions) {
    if (!isForbiddenTradeSymbol(row.symbol)) out.add(row.symbol);
  }
  return [...out].sort();
}
