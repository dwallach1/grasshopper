/**
 * Reads today's desk bundle into the Orrery world.
 * New feeds live on OrreryExtras. Null feeds stay missing. Nothing here is invented.
 */
import { heldDays } from '../desk-curve';
import { bookBreath, fieldBodies, fieldSparks, type FieldBody, type FieldHue } from '../field-bodies';
import type { DeskPayload, EquityEarningsRow } from '../ledger-types';
import { latestMemePnl, memeDesk } from '../meme-book';
import { latestPredictionPnl, predictionDesk } from '../prediction-book';
import { assembleStewardBooks, BOOKS_STEWARDS, type BooksLot, type BooksSection, type BooksStewardSlug } from '../steward-books';
import { assembleLeaderboard } from '../desk-leaderboard';

import { IPHONE_BUDGET } from './budget';
import { readGhosts } from './ghosts';
import { memoryPoint, planetWorld, systemOrigin } from './layout';
import { readNebula } from './nebula';
import {
  horizonCue,
  memoryBrightness,
  moonClose,
  orbitOmega,
  planetScale,
  pnlSaturation,
  resolutionOmega,
  ringSignal,
  daysUntil,
  stopPlacement,
} from './placement';
import { missingSignal, numberSignal, storedSignal, type Signal } from './signal';
import type {
  AgentNarration,
  BookDailyStateRow,
  DecisionTimelineEvent,
  EarningsMoon,
  FillSpark,
  IntradayPoint,
  LotDailyMark,
  LotIntradayMark,
  LotRiskState,
  MemoryStar,
  OrreryExtras,
  OrreryFeeds,
  OrreryPlanet,
  OrrerySystem,
  OrreryUnit,
  OrreryWorld,
} from './types';

const STAR = {
  quantanamo: '#5CE1E6',
  oddsborne: '#B18CFF',
  bandit: '#FF6AD5',
} as const satisfies Record<BooksStewardSlug, string>;

const VENUE = {
  quantanamo: 'equity',
  oddsborne: 'prediction',
  bandit: 'meme',
} as const satisfies Record<BooksStewardSlug, 'equity' | 'prediction' | 'meme'>;

export function readOrrery(desk: DeskPayload, extras: OrreryExtras, nowMs: number): OrreryWorld {
  const clock = Number.isFinite(nowMs) ? nowMs : Date.parse(desk.generated_at);
  const books = assembleStewardBooks(desk, clock);
  const openedAt = openTimes(desk);
  const closedAt = closeTimes(desk);
  const bodies = fieldBodies(books.sections, openedAt, closedAt);
  const liveBodies = bodies.filter((body) => body.life === 'live');
  const sparks = fieldSparks(liveBodies, (desk.fill_log ?? []).map((row) => ({
    symbol: row.symbol,
    price: row.price,
    at: row.at,
  })));
  const lots = new Map<string, BooksLot>();
  for (const section of books.sections) {
    for (const lot of [...section.open, ...section.closed]) lots.set(lot.holding.id, lot);
  }
  const peak = liveBodies.reduce((max, body) => (body.value !== null && body.value > max ? body.value : max), 0);
  const ranked = [...liveBodies].sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.id.localeCompare(b.id));
  const kept = ranked.slice(0, IPHONE_BUDGET.maxPlanets);
  const resolutions = resolutionByLot(desk);
  const planets = kept
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((body) => {
      const planet = planetOf(body, peak, extras, desk, sparks, resolutions, clock);
      return planet ? [planet] : [];
    });
  const memory = memoryOf(bodies.filter((body) => body.life === 'closed'), lots);
  const board = assembleLeaderboard(desk);
  const systems = BOOKS_STEWARDS.map((steward) => systemOf(
    steward.slug,
    steward.name,
    steward.unit,
    books.sections.find((section) => section.slug === steward.slug) ?? null,
    desk,
    extras.bookDailyState,
    board.rows.find((row) => row.id === steward.slug) ?? null,
  ));
  const nebula = readNebula(desk, extras.paperRuleDaily);
  return {
    generatedAt: desk.generated_at,
    nowMs: clock,
    feeds: feedsOf(extras),
    systems,
    planets,
    memory: memory.stars,
    ghosts: readGhosts(extras.decisionCandidates, extras.decisionMarks, clock),
    nebula: nebula.bodies,
    filaments: nebula.filaments,
    letter: letterOf(extras),
    clippedPlanets: ranked.length - kept.length,
    clippedMemory: memory.clipped,
  };
}

function feedsOf(extras: OrreryExtras): OrreryFeeds {
  return {
    dailyMarks: extras.lotDailyMarks !== null,
    intraday: extras.lotIntradayMarks !== null,
    risk: extras.lotRiskState !== null,
    bookDaily: extras.bookDailyState !== null,
    narration: extras.agentNarration !== null,
    timeline: extras.decisionTimeline !== null,
    letter: extras.dailyLetter !== null,
    paperDaily: extras.paperRuleDaily !== null,
    passes: extras.decisionCandidates !== null,
    passMarks: extras.decisionMarks !== null,
  };
}

function letterOf(extras: OrreryExtras): OrreryWorld['letter'] {
  const rows = extras.dailyLetter;
  if (rows === null) return missingSignal('daily_letter');
  const written = rows.filter((row) => row.body !== null && row.body.trim().length > 0);
  written.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || a.steward.localeCompare(b.steward));
  const latest = written[0];
  if (!latest) return missingSignal('daily_letter');
  return storedSignal(latest, 'daily_letter', latest.sessionDate);
}

function openTimes(desk: DeskPayload): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of desk.positions ?? []) {
    if (row.opened_at) {
      map.set(row.symbol, row.opened_at);
    }
  }
  const predictions = predictionDesk(desk);
  for (const row of predictions.positions) {
    if (row.opened_at) map.set(row.id, row.opened_at);
  }
  const meme = memeDesk(desk);
  for (const row of meme.positions) {
    if (row.opened_at) map.set(row.id, row.opened_at);
  }
  return map;
}

function closeTimes(desk: DeskPayload): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of desk.positions ?? []) {
    if (row.closed_at) map.set(row.symbol, row.closed_at);
  }
  return map;
}

function resolutionByLot(desk: DeskPayload): Map<string, string> {
  const map = new Map<string, string>();
  const predictions = predictionDesk(desk);
  const markets = new Map(predictions.markets.map((row) => [row.id, row.close_time]));
  for (const row of predictions.positions) {
    const close = markets.get(row.market_id);
    if (close) map.set(`pm:${row.id}`, close);
  }
  return map;
}

function sourceTable(id: string): string {
  if (id.startsWith('eq-closed:')) return 'position_episodes';
  if (id.startsWith('pm:')) return 'pm_positions';
  if (id.startsWith('meme:')) return 'meme_positions';
  return 'book.names';
}

function latestDaily(rows: readonly LotDailyMark[] | null, id: string, symbol: string): LotDailyMark | null {
  if (rows === null) return null;
  let best: LotDailyMark | null = null;
  for (const row of rows) {
    if (row.lotId !== id && row.symbol !== symbol) continue;
    if (!best || row.sessionDate > best.sessionDate) best = row;
  }
  return best;
}

function riskFor(rows: readonly LotRiskState[] | null, id: string, symbol: string): LotRiskState | null {
  if (rows === null) return null;
  let best: LotRiskState | null = null;
  for (const row of rows) {
    if (row.lotId !== id && row.symbol !== symbol) continue;
    const stamp = row.changedAt ?? '';
    const bestStamp = best?.changedAt ?? '';
    if (!best || stamp > bestStamp) best = row;
  }
  return best;
}

function earningsFor(rows: readonly EquityEarningsRow[] | undefined, symbol: string): EquityEarningsRow | null {
  if (rows === undefined) return null;
  return rows.find((row) => row.symbol === symbol) ?? null;
}

function dayTrack(rows: readonly LotIntradayMark[] | null, id: string, symbol: string): Signal<readonly IntradayPoint[]> {
  if (rows === null) return missingSignal('lot_intraday_marks');
  const points = rows
    .filter((row) => (row.lotId === id || row.symbol === symbol) && Number.isFinite(row.price) && row.price > 0)
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((row) => ({ at: row.at, price: row.price }));
  return storedSignal(points, 'lot_intraday_marks', points[points.length - 1]?.at ?? null);
}

function narrationFor(
  rows: readonly AgentNarration[] | null,
  symbol: string,
  steward: BooksStewardSlug,
): Signal<readonly AgentNarration[]> {
  if (rows === null) return missingSignal('agent_narration');
  const matched = rows
    .filter((row) => row.steward === steward && row.symbols.includes(symbol))
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at));
  return storedSignal(matched, 'agent_narration', matched[matched.length - 1]?.at ?? null);
}

function timelineFor(
  rows: readonly DecisionTimelineEvent[] | null,
  symbol: string,
  steward: BooksStewardSlug,
): Signal<readonly DecisionTimelineEvent[]> {
  if (rows === null) return missingSignal('decision_timeline');
  const matched = rows
    .filter((row) => row.steward === steward && row.symbol === symbol)
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at));
  return storedSignal(matched, 'decision_timeline', matched[matched.length - 1]?.at ?? null);
}

function planetOf(
  body: FieldBody,
  peak: number,
  extras: OrreryExtras,
  desk: DeskPayload,
  sparks: readonly { id: string; radius: number; angle: number }[],
  resolutions: ReadonlyMap<string, string>,
  nowMs: number,
): OrreryPlanet | null {
  const steward = stewardSlug(body.steward);
  if (!steward) return null;
  const symbol = body.symbol;
  const daily = latestDaily(extras.lotDailyMarks, body.id, symbol);
  const risk = riskFor(extras.lotRiskState, body.id, symbol);
  const print = earningsFor(desk.earnings, symbol);
  const held = heldDays(body.openedAt, nowMs);
  const resolution = daysUntil(resolutions.get(body.id) ?? null, nowMs);
  const omega = steward === 'oddsborne' && resolutions.has(body.id)
    ? resolutionOmega(resolution)
    : orbitOmega(held);
  const approach: Signal<number> = daily !== null && daily.low !== null && body.line !== null && body.line > 0
    ? numberSignal((daily.low - body.line) / body.line, 'lot_daily_marks.low', daily.fetchedAt)
    : missingSignal<number>('lot_daily_marks.low');
  const moon = moonOf(print, desk.earnings, nowMs);
  const fills = fillSparks(body, sparks, desk);
  return {
    id: body.id,
    symbol,
    name: body.name,
    steward,
    unit: body.unit,
    angle: body.angle,
    placementRadius: body.radius,
    kind: body.kind,
    world: planetWorld(steward, body.angle, body.radius),
    scale: planetScale(body.value, peak),
    hue: body.hue,
    saturation: pnlSaturation(body.pnl, body.value),
    pulse: extras.lotDailyMarks === null
      ? missingSignal('lot_daily_marks.day_change_pct')
      : numberSignal(daily?.dayChangePct ?? null, 'lot_daily_marks.day_change_pct', daily?.fetchedAt ?? null),
    rings: extras.lotRiskState === null
      ? missingSignal('lot_risk_state.ratchet_stage')
      : ringSignal(risk?.stage ?? null, risk?.changedAt ?? null),
    value: body.value,
    pnl: body.pnl,
    mark: body.mark,
    line: body.line,
    entry: body.entry,
    heldDays: held === null ? missingSignal('opened_at') : storedSignal(held, 'opened_at', body.openedAt),
    omega,
    horizon: horizonCue(body.mark, body.line),
    earnings: moon,
    earningsFeed: desk.earnings === undefined ? 'missing' : 'stored',
    dayTrack: dayTrack(extras.lotIntradayMarks, body.id, symbol),
    closestApproach: approach,
    fills,
    narration: narrationFor(extras.agentNarration, symbol, steward),
    timeline: timelineFor(extras.decisionTimeline, symbol, steward),
    why: body.why,
    sourceTable: sourceTable(body.id),
    openedAt: body.openedAt,
  };
}

function moonOf(
  print: EquityEarningsRow | null,
  feed: readonly EquityEarningsRow[] | undefined,
  nowMs: number,
): EarningsMoon | null {
  if (feed === undefined || print === null) return null;
  const days = reportDays(print.report_date, nowMs);
  const close = moonClose(days);
  return {
    reportDate: print.report_date,
    days: days === null ? missingSignal('v_earnings_sheet.report_date') : storedSignal(days, 'v_earnings_sheet.report_date', print.report_date),
    close: close === null ? missingSignal('v_earnings_sheet.report_date') : storedSignal(close, 'v_earnings_sheet.report_date', print.report_date),
  };
}

function reportDays(reportDate: string | null, nowMs: number): number | null {
  if (!reportDate || !Number.isFinite(nowMs)) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(reportDate);
  if (!match) return null;
  const stamp = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.round((stamp - nowMs) / 86_400_000);
}

function fillSparks(
  body: FieldBody,
  sparks: readonly { id: string; radius: number; angle: number }[],
  desk: DeskPayload,
): FillSpark[] {
  const prices = (desk.fill_log ?? []).flatMap((row) => {
    if (row.symbol !== body.symbol || row.price === null || !(row.price > 0)) return [];
    return [{ at: row.at, price: row.price }];
  }).sort((a, b) => a.at.localeCompare(b.at));
  const placed = sparks.filter((spark) => spark.id === body.id);
  return prices.slice(-6).map((row, index) => ({
    at: row.at,
    price: row.price,
    radius: placed[index]?.radius ?? stopPlacement(row.price, body.line).radius,
    angle: placed[index]?.angle ?? body.angle,
  }));
}

type MemoryField = {
  readonly stars: MemoryStar[];
  readonly clipped: number;
};

function memoryOf(
  closed: readonly FieldBody[],
  lots: ReadonlyMap<string, BooksLot>,
): MemoryField {
  const stars: MemoryStar[] = [];
  for (const body of closed) {
    const steward = stewardSlug(body.steward);
    if (!steward) continue;
    const lot = lots.get(body.id);
    const pnl = body.pnl;
    stars.push({
      id: body.id,
      symbol: body.symbol,
      name: body.name,
      steward,
      unit: body.unit,
      point: memoryPoint(body.id),
      brightness: memoryBrightness(pnl, lot?.holding.cost ?? body.entry, lot?.holding.size ?? null),
      hue: hueOf(pnl),
      pnl,
      closedAt: body.closedAt,
    });
  }
  stars.sort((a, b) => a.id.localeCompare(b.id));
  return {
    stars: stars.slice(0, IPHONE_BUDGET.maxMemory),
    clipped: Math.max(0, stars.length - IPHONE_BUDGET.maxMemory),
  };
}

function hueOf(pnl: number | null): FieldHue {
  if (pnl === null || !Number.isFinite(pnl) || pnl === 0) return pnl === 0 ? 'flat' : 'unmarked';
  return pnl > 0 ? 'up' : 'down';
}

function stewardSlug(value: string): BooksStewardSlug | null {
  if (value === 'quantanamo' || value === 'oddsborne' || value === 'bandit') return value;
  return null;
}

function systemOf(
  slug: BooksStewardSlug,
  name: string,
  unit: OrreryUnit,
  section: BooksSection | null,
  desk: DeskPayload,
  daily: readonly BookDailyStateRow[] | null,
  standing: { now: number | null; return_pct: number | null; max_drawdown_pct: number | null; last_marked: string | null } | null,
): OrrerySystem {
  const bookRow = latestBook(daily, slug);
  const nav = numberSignal(standing?.now ?? section?.value ?? null, 'leaderboard.now', standing?.last_marked ?? desk.book.observed_at);
  const cashRatio = cashRatioOf(slug, desk, bookRow);
  const deployed = deployedOf(slug, desk, bookRow, daily);
  const dayPnl = dayPnlOf(slug, desk, bookRow, daily);
  const breath: Signal<number> = nav.state === 'stored' && dayPnl.state === 'stored'
    ? numberSignal(bookBreath(dayPnl.value, nav.value), 'book.day_pnl', desk.book.observed_at)
    : missingSignal<number>('book.day_pnl');
  const drawdown = daily === null
    ? numberSignal(standing?.max_drawdown_pct ?? null, 'leaderboard.max_drawdown_pct', standing?.last_marked ?? null)
    : numberSignal(worstDrawdown(daily, slug), 'book_daily_state.drawdown_pct', bookRow?.sessionDate ?? null);
  const score = (desk.scorecard?.stewards ?? []).find((row) => row.steward === slug);
  return {
    slug,
    name,
    unit,
    origin: systemOrigin(slug),
    nav,
    cashRatio,
    deployed,
    dayPnl,
    breath,
    returnSinceStart: numberSignal(standing?.return_pct ?? section?.return_pct ?? null, 'leaderboard.return_pct', standing?.last_marked ?? null),
    maxDrawdown: drawdown,
    hitRate: numberSignal(score?.hit_rate ?? null, 'v_steward_scorecard.hit_rate', null),
    lastActivityAt: lastActivity(desk, slug),
    star: STAR[slug],
  };
}

function latestBook(rows: readonly BookDailyStateRow[] | null, slug: BooksStewardSlug): BookDailyStateRow | null {
  if (rows === null) return null;
  let best: BookDailyStateRow | null = null;
  for (const row of rows) {
    if (row.steward !== slug) continue;
    if (!best || row.sessionDate > best.sessionDate) best = row;
  }
  return best;
}

function worstDrawdown(rows: readonly BookDailyStateRow[], slug: BooksStewardSlug): number | null {
  let worst: number | null = null;
  for (const row of rows) {
    if (row.steward !== slug || row.drawdownPct === null || !Number.isFinite(row.drawdownPct)) continue;
    if (worst === null || Math.abs(row.drawdownPct) > Math.abs(worst)) worst = row.drawdownPct;
  }
  return worst;
}

function cashRatioOf(
  slug: BooksStewardSlug,
  desk: DeskPayload,
  bookRow: BookDailyStateRow | null,
): Signal<number> {
  if (bookRow && bookRow.cash !== null && bookRow.nav !== null && bookRow.nav > 0) {
    return numberSignal(bookRow.cash / bookRow.nav, 'book_daily_state.cash', bookRow.sessionDate);
  }
  if (slug === 'quantanamo') {
    const cash = desk.book.cash;
    const nav = desk.book.current_nav;
    if (cash === null || nav === null || !(nav > 0)) return missingSignal('book.cash');
    return numberSignal(cash / nav, 'book.cash', desk.book.observed_at);
  }
  if (slug === 'oddsborne') {
    const row = latestPredictionPnl(predictionDesk(desk));
    if (!row || row.cash === null || row.equity === null || !(row.equity > 0)) return missingSignal('pm_pnl.cash');
    return numberSignal(row.cash / row.equity, 'pm_pnl.cash', row.as_of);
  }
  const row = latestMemePnl(memeDesk(desk));
  if (!row || row.cash_sol === null || row.equity_sol === null || !(row.equity_sol > 0)) return missingSignal('meme_pnl.cash_sol');
  return numberSignal(row.cash_sol / row.equity_sol, 'meme_pnl.cash_sol', row.as_of);
}

function deployedOf(
  slug: BooksStewardSlug,
  desk: DeskPayload,
  bookRow: BookDailyStateRow | null,
  daily: readonly BookDailyStateRow[] | null,
): Signal<number> {
  if (daily !== null) {
    return numberSignal(bookRow?.deployedPct ?? null, 'book_daily_state.deployed_pct', bookRow?.sessionDate ?? null);
  }
  if (slug !== 'quantanamo') return missingSignal('book_daily_state.deployed_pct');
  const deployed = desk.book.deployed;
  const nav = desk.book.current_nav;
  if (deployed === null || nav === null || !(nav > 0)) return missingSignal('book.deployed');
  return numberSignal(deployed / nav, 'book.deployed', desk.book.observed_at);
}

function dayPnlOf(
  slug: BooksStewardSlug,
  desk: DeskPayload,
  bookRow: BookDailyStateRow | null,
  daily: readonly BookDailyStateRow[] | null,
): Signal<number> {
  if (slug === 'quantanamo' && daily === null) {
    return numberSignal(desk.book.day_pnl, 'book.day_pnl', desk.book.observed_at);
  }
  if (daily === null) return missingSignal('book_daily_state.realized_pnl_day');
  return numberSignal(bookRow?.realizedPnlDay ?? null, 'book_daily_state.realized_pnl_day', bookRow?.sessionDate ?? null);
}

function lastActivity(desk: DeskPayload, slug: BooksStewardSlug): string | null {
  const venue = VENUE[slug];
  let best: string | null = null;
  for (const row of desk.fill_log ?? []) {
    if (row.venue && row.venue !== venue) continue;
    if (!row.venue && slug !== 'quantanamo') continue;
    if (!row.at) continue;
    if (best === null || row.at > best) best = row.at;
  }
  const agent = (desk.team?.agents ?? []).find((row) => row.slug === slug);
  const beat = agent?.heartbeat_at ?? null;
  if (beat && (best === null || beat > best)) best = beat;
  return best;
}

export type { OrreryWorld };
