import { calendarDaysBetween } from './clock';
import type { DeskBundle, EarningsRecord, LotMarkRecord, PositionRecord, RiskRecord } from './parse';
import { missing, traced } from './trace';
import type { LotModel, RatchetStage, Traced, WaterlineStrand } from './types';
import { isForbiddenTradeSymbol } from './voice-guard';

export type OpenLot = {
  symbol: string;
  position: PositionRecord;
  nameMark: number | null;
  nameQty: number | null;
  nameCost: number | null;
  namePnl: number | null;
};

/** True for a position row whose episode ended: not open, or open with a stored closed_at. */
export function isClosedEpisode(position: PositionRecord): boolean {
  return position.status !== 'open' || position.closedAt !== null;
}

/**
 * book.names ∩ open episodes (status = open and no closed_at), minus symbols that
 * must not be ideas. Harvested from PR #244's open-episode-only filter.
 */
export function openBookLots(bundle: DeskBundle): OpenLot[] {
  const openBySymbol = new Map<string, PositionRecord>();
  for (const position of bundle.positions) {
    if (isClosedEpisode(position)) continue;
    if (isForbiddenTradeSymbol(position.symbol)) continue;
    const prior = openBySymbol.get(position.symbol);
    if (prior === undefined) openBySymbol.set(position.symbol, position);
  }
  const lots: OpenLot[] = [];
  for (const name of bundle.names) {
    if (isForbiddenTradeSymbol(name.symbol)) continue;
    const position = openBySymbol.get(name.symbol);
    if (position === undefined) continue;
    lots.push({
      symbol: name.symbol,
      position,
      nameMark: name.mark,
      nameQty: name.quantity,
      nameCost: name.averageCost,
      namePnl: name.pnl,
    });
  }
  return lots;
}

/** The lot's own latest mark, else the symbol's latest mark that is not from a closed episode. */
function latestMark(marks: readonly LotMarkRecord[], lotId: string, symbol: string, closedIds: ReadonlySet<string>): LotMarkRecord | null {
  let matched: LotMarkRecord | null = null;
  let named: LotMarkRecord | null = null;
  for (const mark of marks) {
    if (mark.lotId === lotId && (matched === null || mark.sessionDate > matched.sessionDate)) matched = mark;
    if (mark.symbol === symbol && !closedIds.has(mark.lotId) && (named === null || mark.sessionDate > named.sessionDate)) named = mark;
  }
  return matched ?? named;
}

function riskFor(rows: readonly RiskRecord[], lotId: string): RiskRecord | null {
  for (const row of rows) {
    if (row.lotId === lotId) return row;
  }
  return null;
}

function futureReport(rows: readonly EarningsRecord[], lotId: string, session: string | null): EarningsRecord | null {
  let best: EarningsRecord | null = null;
  for (const row of rows) {
    if (row.lotId !== lotId) continue;
    if (row.reported === true) continue;
    if (row.reportDate === null) continue;
    if (session !== null && row.reportDate <= session) continue;
    if (best === null || (best.reportDate !== null && row.reportDate < best.reportDate)) best = row;
  }
  return best;
}

function percentDistance(price: number | null, line: number | null): number | null {
  if (price === null || line === null || price === 0) return null;
  return ((price - line) / price) * 100;
}

function numberTrace(
  value: number | null,
  source: string,
  rowId: string,
  field: string,
  observedAt: string | null,
  writer: string | null,
  reason: string,
): Traced<number> {
  if (value === null) return missing(source, field, reason);
  return traced(value, source, rowId, field, observedAt, writer);
}

export function buildLots(bundle: DeskBundle): LotModel[] {
  const nav = bundle.book?.currentNav ?? null;
  const observed = bundle.book?.observedAt ?? null;
  const writer = bundle.book?.writer ?? null;
  const lots: LotModel[] = [];
  const closedIds = new Set(bundle.positions.filter(isClosedEpisode).map((position) => position.id));
  for (const open of openBookLots(bundle)) {
    const mark = latestMark(bundle.lotMarks, open.position.id, open.symbol, closedIds);
    const risk = riskFor(bundle.riskState, open.position.id);
    const session = mark?.sessionDate ?? null;
    const storedDistance = mark?.distancePct ?? null;
    const linePrice = mark?.linePrice ?? open.position.invalidationPrice;
    const distance = storedDistance ?? percentDistance(open.nameMark, open.position.invalidationPrice);
    const distanceSource = storedDistance !== null ? (mark?.table ?? 'lot_daily_marks') : 'position_episodes';
    const distanceField = storedDistance !== null ? 'distance_to_stop_pct' : 'invalidation_price';
    const distanceAt = storedDistance !== null ? session : observed;
    const prev = percentDistance(mark?.prevClose ?? null, mark?.linePrice ?? null);
    const costPct = percentDistance(open.nameCost, linePrice);
    const weight = nav !== null && nav > 0 && open.nameQty !== null && open.nameMark !== null
      ? (open.nameQty * open.nameMark) / nav
      : null;
    const stage: RatchetStage | null = mark?.stage ?? risk?.stage ?? null;
    const report = futureReport(bundle.earnings, open.position.id, session);
    const gateDays = report?.reportDate !== undefined && report?.reportDate !== null && session !== null
      ? calendarDaysBetween(session, report.reportDate)
      : null;
    const gate = gateDays !== null && gateDays >= 0 ? gateDays : null;
    const seat = risk?.earningsHold ?? null;
    const locked = open.nameCost !== null && linePrice !== null ? open.nameCost < linePrice : null;
    const live = risk?.linePrice ?? open.position.invalidationPrice;
    const rowId = open.position.id;
    lots.push({
      symbol: open.symbol,
      lotId: rowId,
      mark: numberTrace(open.nameMark, 'book', open.symbol, 'mark', observed, writer, 'not_stored'),
      line: numberTrace(linePrice, mark?.table ?? 'position_episodes', rowId, 'line_price', session ?? observed, null, 'not_stored'),
      liveLine: numberTrace(live, risk?.table ?? 'position_episodes', rowId, 'line_price', risk?.changedAt ?? observed, null, 'not_stored'),
      quantity: numberTrace(open.nameQty, 'book', open.symbol, 'quantity', observed, writer, 'not_stored'),
      averageCost: numberTrace(open.nameCost, 'book', open.symbol, 'average_cost', observed, writer, 'not_stored'),
      distancePct: numberTrace(distance, distanceSource, rowId, distanceField, distanceAt, null, 'not_stored'),
      prevDistancePct: numberTrace(
        mark?.prevClose === null || mark === null ? null : prev,
        mark?.table ?? 'lot_daily_marks',
        rowId,
        'prev_close',
        session,
        null,
        'not_stored',
      ),
      weight: numberTrace(weight, 'book', open.symbol, 'mark', observed, writer, 'not_stored'),
      stage: stage === null
        ? missing('lot_daily_marks', 'ratchet_stage', 'not_stored')
        : traced(stage, mark?.table ?? risk?.table ?? 'lot_daily_marks', rowId, 'ratchet_stage', session, null),
      pnl: numberTrace(open.namePnl, 'book', open.symbol, 'pnl', observed, writer, 'not_stored'),
      riskToStop: numberTrace(mark?.riskToStop ?? null, mark?.table ?? 'lot_daily_marks', rowId, 'risk_to_stop', session, null, 'not_stored'),
      gateDays: gate === null
        ? missing('earnings', 'report_date', 'not_stored')
        : traced(gate, 'earnings', report?.lotId ?? rowId, 'report_date', report?.reportDate ?? null, null),
      earningsSeat: seat === null
        ? missing('lot_risk_state', 'is_earnings_hold', 'not_stored')
        : traced(seat, risk?.table ?? 'lot_risk_state', rowId, 'is_earnings_hold', risk?.changedAt ?? null, null),
      costPct: numberTrace(costPct, 'book', open.symbol, 'average_cost', observed, writer, 'not_stored'),
      lockedProfit: locked === null
        ? missing('book', 'average_cost', 'not_stored')
        : traced(locked, 'book', open.symbol, 'average_cost', observed, writer),
    });
  }
  lots.sort(compareLots);
  return lots;
}

function compareLots(left: LotModel, right: LotModel): number {
  const leftDistance = left.distancePct.value;
  const rightDistance = right.distancePct.value;
  if (leftDistance === null && rightDistance === null) return left.symbol.localeCompare(right.symbol);
  if (leftDistance === null) return 1;
  if (rightDistance === null) return -1;
  if (leftDistance !== rightDistance) return leftDistance - rightDistance;
  return left.symbol.localeCompare(right.symbol);
}

export function waterlineOf(lots: readonly LotModel[]): WaterlineStrand[] {
  return lots.map((lot) => ({
    symbol: lot.symbol,
    lotId: lot.lotId,
    distancePct: lot.distancePct.value,
    prevDistancePct: lot.prevDistancePct.value,
    weight: lot.weight.value,
    stage: lot.stage.value,
    gateDays: lot.gateDays.value,
    earningsSeat: lot.earningsSeat.value === true,
    costPct: lot.costPct.value,
    lockedProfit: lot.lockedProfit.value === true,
    provenance: lot.distancePct,
  }));
}
