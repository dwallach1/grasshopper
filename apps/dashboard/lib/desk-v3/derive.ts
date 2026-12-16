/**
 * Pure derivation engine: raw ledger rows in, every desk view out.
 * No I/O, no clocks except the injected now, no fixtures. A figure that has
 * no stored source is null and renders as "no signal" — never 0.
 */
import type {
  Num, RawDesk, RawEpisode, RawExposure, RawFill, RawIntent, RawLesson, RawNarration,
  RawOutcome, RawRisk, RawRule, RawSnapshot, RawTables,
} from './types';
import { RAW_TABLES } from './types';

export const START_NAV = 5000;
export const START_DATE = '2026-08-24';
/** A print this many days out (or sooner) occupies an earnings seat. */
export const SEAT_WINDOW_DAYS = 14;
export const BLOCKED_SYMBOLS: ReadonlySet<string> = new Set(['PLTR']);

/** Live desk rules (desk_rules profit-ratchet-8-12-trail-7 and the book caps). */
export const RULES = {
  maxLots: 8,
  maxEarningsSeats: 2,
  maxWeeklyStarters: 6,
  riskBudgetPct: 0.10,
  deployTargetLo: 0.60,
  deployTargetHi: 0.80,
  deployCeiling: 0.90,
  ratchetCostPct: 0.08,
  ratchetTrailPct: 0.12,
  trailKeep: 0.93,
  trimPct: 0.20,
} as const;

// ---------- primitives ----------

export function num(value: Num): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

const nyFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Calendar date in New York (the session date) for a timestamp. */
export function nyDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(iso + 'T12:00:00Z') : ts(iso);
  if (t === null || !Number.isFinite(t)) return null;
  return nyFmt.format(new Date(t));
}

/** Parses ISO and Postgres text timestamps ("2026-12-16 20:54:45.9+00"). */
export function ts(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const norm = iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const t = Date.parse(norm);
  return Number.isFinite(t) ? t : null;
}

/** Monday (YYYY-MM-DD) of the NY week containing date. */
export function weekStart(date: string): string {
  const d = new Date(date + 'T12:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: number, b: number): number {
  return Math.max(0, (b - a) / 86_400_000);
}

const blocked = (symbol: string | null | undefined): boolean =>
  typeof symbol === 'string' && BLOCKED_SYMBOLS.has(symbol.trim().toUpperCase());
const mentionsBlocked = (text: string | null | undefined): boolean =>
  typeof text === 'string' && /\bPLTR\b/i.test(text);

/** Matches the restricted symbol and the company name as whole words. */
const RESTRICTED_TEXT = /\b(PLTR|Palantir)\b/gi;
const RESTRICTED_REPLACEMENT = 'restricted symbol';
const RULE_TEXT_KEYS = ['title', 'purpose', 'mechanism', 'ruling_summary'] as const;

export function redactRestricted(text: string): string {
  return text.replace(RESTRICTED_TEXT, RESTRICTED_REPLACEMENT);
}

function redactRule(rule: RawRule): RawRule {
  let out = rule;
  for (const k of RULE_TEXT_KEYS) {
    const v = rule[k];
    if (typeof v === 'string') {
      const red = redactRestricted(v);
      if (red !== v) {
        if (out === rule) out = { ...rule };
        out[k] = red;
      }
    }
  }
  return out;
}

/**
 * Defense in depth: the edge already drops PLTR. Drop it again here, along with
 * narration, lessons and letters that name it, and coerce missing tables to [].
 */
export function sanitize(raw: RawDesk): RawDesk {
  const t = raw.tables ?? ({} as RawTables);
  const list = <K extends keyof RawTables>(k: K): RawTables[K] =>
    (Array.isArray(t[k]) ? t[k] : []) as RawTables[K];
  const intents = list('trade_intents').filter((r) => !blocked(r.symbol));
  const intentIds = new Set(intents.map((r) => r.id));
  const tables: RawTables = {
    account_snapshots: list('account_snapshots'),
    portfolio_exposure: list('portfolio_exposure').filter((r) => !blocked(r.symbol)),
    position_episodes: list('position_episodes').filter((r) => !blocked(r.symbol)),
    trade_intents: intents,
    broker_fills: list('broker_fills').filter((r) => intentIds.has(r.trade_intent_id)),
    trade_outcomes: list('trade_outcomes').filter((r) => !blocked(r.instrument)),
    lot_risk_state: list('lot_risk_state').filter((r) => !blocked(r.symbol)),
    equity_implied_moves: list('equity_implied_moves').filter((r) => !blocked(r.symbol)),
    catalysts: list('catalysts').filter((r) => !blocked(r.symbol)),
    // Rule prose is redacted, not dropped: active rules stay intact.
    desk_rules: list('desk_rules').map(redactRule),
    research_lessons: list('research_lessons').filter((r) => !mentionsBlocked(r.summary)),
    research_queue: list('research_queue').filter((r) => !mentionsBlocked(r.topic) && !mentionsBlocked(r.reason)),
    agent_narration: list('agent_narration').filter((r) => !blocked(r.symbol) && !mentionsBlocked(r.text)),
    daily_letter: list('daily_letter').filter((r) => !mentionsBlocked(r.body)),
    benchmark_closes: list('benchmark_closes'),
    runs: list('runs'),
    desk_agents: list('desk_agents'),
  };
  const missing = { ...(raw.missing ?? {}) };
  for (const k of RAW_TABLES) if (!Array.isArray(t[k]) && !missing[k]) missing[k] = 'not_returned';
  return { ...raw, tables, missing };
}

// ---------- book ----------

export interface DailyPoint { date: string; nav: number; cash: number | null; at: string }

/** Last snapshot per NY session date, ascending. */
export function dailyCloses(snaps: readonly RawSnapshot[]): DailyPoint[] {
  const byDate = new Map<string, { t: number; p: DailyPoint }>();
  for (const s of snaps) {
    const nav = num(s.total_value);
    const t = ts(s.observed_at);
    const date = nyDate(s.observed_at);
    if (nav === null || nav <= 0 || t === null || date === null) continue;
    const prev = byDate.get(date);
    if (!prev || t >= prev.t) byDate.set(date, { t, p: { date, nav, cash: num(s.cash), at: s.observed_at } });
  }
  return [...byDate.values()].map((v) => v.p).sort((a, b) => a.date.localeCompare(b.date));
}

export interface Holding { symbol: string; qty: number; avg: number | null; last: number | null; value: number | null; at: string }

/** Rows of the newest exposure observation. */
export function latestHoldings(rows: readonly RawExposure[]): Holding[] {
  let maxT = -Infinity;
  for (const r of rows) { const t = ts(r.observed_at); if (t !== null && t > maxT) maxT = t; }
  if (!Number.isFinite(maxT)) return [];
  return rows
    .filter((r) => ts(r.observed_at) === maxT)
    .map((r) => {
      const qty = num(r.quantity) ?? 0;
      const last = num(r.last_price);
      return { symbol: r.symbol, qty, avg: num(r.average_buy_price), last, value: last === null ? null : qty * last, at: r.observed_at };
    })
    .filter((h) => h.qty > 0);
}

export interface Book {
  asOf: string | null;
  nav: number | null;
  cash: number | null;
  invested: number | null;
  deployedPct: number | null;
  dayPnl: number | null;
  dayPct: number | null;
  prevClose: number | null;
  sinceStart: number | null;
  sinceStartPct: number | null;
  hwm: number | null;
  drawdownPct: number | null;
  markAt: string | null;
}

export function deriveBook(t: RawTables): Book {
  const snaps = [...t.account_snapshots]
    .filter((s) => (num(s.total_value) ?? 0) > 0 && ts(s.observed_at) !== null)
    .sort((a, b) => (ts(a.observed_at) ?? 0) - (ts(b.observed_at) ?? 0));
  const latest = snaps.at(-1) ?? null;
  const holdings = latestHoldings(t.portfolio_exposure);
  const nav = latest ? num(latest.total_value) : null;
  const cash = latest ? num(latest.cash) : null;
  const invested = holdings.length && holdings.every((h) => h.value !== null)
    ? holdings.reduce((s, h) => s + (h.value ?? 0), 0)
    : nav !== null && cash !== null ? nav - cash : null;
  const days = dailyCloses(snaps);
  const today = latest ? nyDate(latest.observed_at) : null;
  const prior = days.filter((d) => today !== null && d.date < today).at(-1) ?? null;
  const prevClose = prior?.nav ?? null;
  let hwm: number | null = null;
  for (const d of days) hwm = hwm === null ? d.nav : Math.max(hwm, d.nav);
  if (hwm !== null && nav !== null) hwm = Math.max(hwm, nav);
  return {
    asOf: latest?.observed_at ?? null,
    nav,
    cash,
    invested,
    deployedPct: nav && invested !== null ? invested / nav : null,
    dayPnl: nav !== null && prevClose !== null ? nav - prevClose : null,
    dayPct: nav !== null && prevClose ? (nav - prevClose) / prevClose : null,
    prevClose,
    sinceStart: nav !== null ? nav - START_NAV : null,
    sinceStartPct: nav !== null ? (nav - START_NAV) / START_NAV : null,
    hwm,
    drawdownPct: nav !== null && hwm ? nav / hwm - 1 : null,
    markAt: holdings[0]?.at ?? null,
  };
}

// ---------- lots ----------

export type RatchetTier = 'structural' | 'cost' | 'trail' | 'trim';

export interface Lot {
  id: string;
  symbol: string;
  qty: number;
  cost: number | null;
  last: number | null;
  value: number | null;
  pnl: number | null;
  pnlPct: number | null;
  line: number | null;
  lineReason: string | null;
  lineNote: string | null;
  /** (last - line) / last. Positive = above the line. */
  toLinePct: number | null;
  riskToLine: number | null;
  /** Stage the ledger holds (lot_risk_state), else derived from gain. */
  stage: RatchetTier | null;
  stageStored: boolean;
  /** Tier the gain alone earns (+8 cost, +12 trail, +20 trim). */
  earnedTier: RatchetTier | null;
  highWater: number | null;
  trailLine: number | null;
  tiers: { cost: number; trail: number; trim: number } | null;
  nextTier: { tier: RatchetTier; price: number; pct: number } | null;
  earningsHold: boolean;
  /** Holding through a print inside the seat window: counts against the 2 earnings seats. */
  seatTaken: boolean;
  seat: string | null;
  nextReport: string | null;
  impliedMovePct: number | null;
  lineInsideImplied: boolean | null;
  openedAt: string | null;
  daysHeld: number | null;
  thesis: string | null;
  lane: string | null;
  sector: string | null;
  starter: string | null;
  belowGate: boolean;
  riskBasis: string | null;
}

export function tierForGain(g: number | null): RatchetTier | null {
  if (g === null) return null;
  if (g >= RULES.trimPct) return 'trim';
  if (g >= RULES.ratchetTrailPct) return 'trail';
  if (g >= RULES.ratchetCostPct) return 'cost';
  return 'structural';
}

function storedTier(stage: string | null | undefined): RatchetTier | null {
  switch ((stage ?? '').toLowerCase()) {
    case 'none': case 'structural': return 'structural';
    case 'cost': return 'cost';
    case 'trail': return 'trail';
    case 'trim': case 'half': case 'trimmed': return 'trim';
    default: return null;
  }
}

function latestBy<T>(rows: readonly T[], key: (r: T) => string, at: (r: T) => string | null | undefined): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) {
    const k = key(r);
    const prev = out.get(k);
    if (!prev || (ts(at(r)) ?? 0) > (ts(at(prev)) ?? 0)) out.set(k, r);
  }
  return out;
}

export function isOpenEpisode(e: RawEpisode): boolean {
  return (e.status === 'open' || e.status === 'closing') && (num(e.quantity) ?? 0) > 0;
}

export function deriveLots(t: RawTables, now: number): Lot[] {
  const holdings = new Map(latestHoldings(t.portfolio_exposure).map((h) => [h.symbol, h]));
  const risk = latestBy<RawRisk>(t.lot_risk_state, (r) => r.lot_id, (r) => r.changed_at);
  const today = nyFmt.format(new Date(now));
  return t.position_episodes.filter(isOpenEpisode).map((e) => {
    const h = holdings.get(e.symbol);
    const r = risk.get(e.id);
    const qty = num(e.quantity) ?? 0;
    const cost = num(e.average_cost);
    const last = h?.last ?? null;
    const line = num(r?.line_price) ?? num(e.invalidation_price);
    const pnlPct = cost && last !== null ? last / cost - 1 : null;
    const earnedTier = tierForGain(pnlPct);
    const stored = storedTier(r?.ratchet_stage);
    const stage = stored ?? earnedTier;
    const hw = num(r?.high_water_price);
    const tiers = cost ? {
      cost: cost * (1 + RULES.ratchetCostPct),
      trail: cost * (1 + RULES.ratchetTrailPct),
      trim: cost * (1 + RULES.trimPct),
    } : null;
    let nextTier: Lot['nextTier'] = null;
    if (tiers && last !== null) {
      const order: Array<[RatchetTier, number]> = [['cost', tiers.cost], ['trail', tiers.trail], ['trim', tiers.trim]];
      const nxt = order.find(([, p]) => last < p);
      if (nxt) nextTier = { tier: nxt[0], price: nxt[1], pct: nxt[1] / last - 1 };
    }
    const implied = t.equity_implied_moves
      .filter((m) => m.symbol === e.symbol && (m.lot_id === null || m.lot_id === e.id) && m.report_date && m.report_date >= today && !m.reported)
      .sort((a, b) => (a.report_date ?? '').localeCompare(b.report_date ?? ''))[0];
    const straddle = num(implied?.straddle_price);
    const under = num(implied?.underlying_price);
    const impliedFromRow = straddle !== null && under ? straddle / under : null;
    const impliedMovePct = impliedFromRow ?? num(e.expected_move);
    const nextReport = implied?.report_date
      ? implied.report_date + (implied.report_timing ? ' ' + implied.report_timing : '')
      : (e.next_report && e.next_report.slice(0, 10) >= today ? e.next_report : null);
    const earningsHold = Boolean(e.earnings_hold ?? r?.is_earnings_hold ?? false);
    const toLinePct = line !== null && last ? (last - line) / last : null;
    const reportDay = nextReport ? nextReport.slice(0, 10) : null;
    const seatTaken = earningsHold && reportDay !== null
      && (Date.parse(reportDay + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86_400_000 <= SEAT_WINDOW_DAYS;
    const opened = ts(e.opened_at);
    return {
      id: e.id,
      symbol: e.symbol,
      qty,
      cost,
      last,
      value: last === null ? null : last * qty,
      pnl: last !== null && cost !== null ? (last - cost) * qty : null,
      pnlPct,
      line,
      lineReason: r?.line_reason ?? null,
      lineNote: e.invalidation_note,
      toLinePct,
      riskToLine: line !== null && last !== null ? Math.max(0, (last - line) * qty) : null,
      stage,
      stageStored: stored !== null,
      earnedTier,
      highWater: hw,
      trailLine: hw !== null && (stage === 'trail' || stage === 'trim') ? hw * RULES.trailKeep : null,
      tiers,
      nextTier,
      earningsHold,
      seatTaken,
      seat: e.seat ?? null,
      nextReport,
      impliedMovePct,
      lineInsideImplied: impliedMovePct !== null && line !== null && last ? (last - line) / last < impliedMovePct : null,
      openedAt: e.opened_at,
      daysHeld: opened === null ? null : daysBetween(opened, now),
      thesis: e.thesis_id,
      lane: e.thesis_lane ?? null,
      sector: e.sector ?? null,
      starter: e.starter?.label ?? null,
      belowGate: e.starter?.below_confidence_gate === true,
      riskBasis: e.risk_basis ?? null,
    } satisfies Lot;
  }).sort((a, b) => (a.toLinePct ?? Infinity) - (b.toLinePct ?? Infinity));
}

// ---------- rule lamps ----------

export type Lamp = 'ok' | 'warn' | 'breach' | 'nosignal';
export interface RuleLamp { id: string; label: string; value: string; detail: string; lamp: Lamp; used: number | null; cap: number | null }

export function weeklyStarters(t: RawTables, now: number): RawEpisode[] {
  const wk = weekStart(nyFmt.format(new Date(now)));
  return t.position_episodes.filter((e) => {
    const d = nyDate(e.opened_at);
    return d !== null && d >= wk && e.status !== 'proposed' && e.status !== 'cancelled';
  });
}

export function deriveLamps(book: Book, lots: readonly Lot[], t: RawTables, now: number): RuleLamp[] {
  const seats = lots.filter((l) => l.seatTaken).length;
  const starters = weeklyStarters(t, now).length;
  const risk = lots.every((l) => l.riskToLine !== null) ? lots.reduce((s, l) => s + (l.riskToLine ?? 0), 0) : null;
  const riskPct = risk !== null && book.nav ? risk / book.nav : null;
  const dep = book.deployedPct;
  const unlined = lots.filter((l) => l.line === null).length;
  const pct = (v: number | null) => (v === null ? 'no signal' : (v * 100).toFixed(1) + '%');
  return [
    {
      id: 'lots', label: 'Lots', used: lots.length, cap: RULES.maxLots,
      value: lots.length + ' / ' + RULES.maxLots,
      detail: 'Max ' + RULES.maxLots + ' open lots at once.',
      lamp: lots.length > RULES.maxLots ? 'breach' : lots.length === RULES.maxLots ? 'warn' : 'ok',
    },
    {
      id: 'seats', label: 'Earnings seats', used: seats, cap: RULES.maxEarningsSeats,
      value: seats + ' / ' + RULES.maxEarningsSeats,
      detail: 'Max ' + RULES.maxEarningsSeats + ' lots held through a print.',
      lamp: seats > RULES.maxEarningsSeats ? 'breach' : seats === RULES.maxEarningsSeats ? 'warn' : 'ok',
    },
    {
      id: 'starters', label: 'Starters this week', used: starters, cap: RULES.maxWeeklyStarters,
      value: starters + ' / ' + RULES.maxWeeklyStarters,
      detail: 'Up to ' + RULES.maxWeeklyStarters + ' new starters per week (Mon–Fri, NY).',
      lamp: starters > RULES.maxWeeklyStarters ? 'breach' : starters === RULES.maxWeeklyStarters ? 'warn' : 'ok',
    },
    {
      id: 'deploy', label: 'Deployed', used: dep, cap: RULES.deployCeiling,
      value: pct(dep),
      detail: 'Target 60–80% when setups qualify; never above 90%.',
      lamp: dep === null ? 'nosignal' : dep > RULES.deployCeiling ? 'breach' : dep < RULES.deployTargetLo || dep > RULES.deployTargetHi ? 'warn' : 'ok',
    },
    {
      id: 'risk', label: 'Risk to lines', used: riskPct, cap: RULES.riskBudgetPct,
      value: pct(riskPct),
      detail: 'Sum of (price − line) × qty against a 10% of NAV budget.',
      lamp: riskPct === null ? 'nosignal' : riskPct > RULES.riskBudgetPct ? 'breach' : riskPct > RULES.riskBudgetPct * 0.8 ? 'warn' : 'ok',
    },
    {
      id: 'lines', label: 'Every lot lined', used: lots.length - unlined, cap: lots.length,
      value: unlined === 0 ? 'all ' + lots.length : unlined + ' missing',
      detail: 'Each open lot carries an invalidation line.',
      lamp: unlined > 0 ? 'breach' : 'ok',
    },
    {
      id: 'margin', label: 'No margin', used: book.cash, cap: null,
      value: book.cash === null ? 'no signal' : book.cash >= 0 ? 'cash ≥ 0' : 'cash < 0',
      detail: 'Cash account only. Equities only until NAV reaches $10k.',
      lamp: book.cash === null ? 'nosignal' : book.cash >= 0 ? 'ok' : 'breach',
    },
  ];
}

// ---------- fills & trades ----------

export interface FillRow { id: string; at: string; date: string | null; symbol: string; side: 'buy' | 'sell'; qty: number; price: number | null; notional: number | null; episodeId: string | null }

export function deriveFills(t: RawTables): FillRow[] {
  const intents = new Map<string, RawIntent>(t.trade_intents.map((i) => [i.id, i]));
  return t.broker_fills.flatMap((f: RawFill) => {
    const i = intents.get(f.trade_intent_id);
    if (!i) return [];
    const qty = num(f.quantity) ?? 0;
    const price = num(f.price);
    return [{
      id: f.id, at: f.executed_at, date: nyDate(f.executed_at), symbol: i.symbol,
      side: i.side === 'sell' ? 'sell' as const : 'buy' as const, qty, price,
      notional: price === null ? null : qty * price, episodeId: i.position_episode_id,
    }];
  }).sort((a, b) => (ts(b.at) ?? 0) - (ts(a.at) ?? 0));
}

export interface ClosedTrade {
  id: string;
  symbol: string;
  thesis: string | null;
  openedAt: string | null;
  closedAt: string | null;
  closedDate: string | null;
  cost: number | null;
  proceeds: number | null;
  pnl: number | null;
  ret: number | null;
  holdDays: number | null;
  exitReason: string | null;
  episodeId: string | null;
}

export function deriveClosed(t: RawTables): ClosedTrade[] {
  return t.trade_outcomes.map((o: RawOutcome) => {
    const cost = num(o.cost);
    const pnl = num(o.realized_pnl);
    const a = ts(o.opened_at);
    const b = ts(o.closed_at);
    return {
      id: o.id, symbol: o.instrument, thesis: o.thesis_id, openedAt: o.opened_at, closedAt: o.closed_at,
      closedDate: nyDate(o.closed_at), cost, proceeds: num(o.proceeds), pnl,
      ret: pnl !== null && cost ? pnl / cost : null,
      holdDays: a !== null && b !== null ? daysBetween(a, b) : null,
      exitReason: o.exit_reason, episodeId: o.source_id ?? null,
    };
  }).sort((x, y) => (ts(y.closedAt) ?? 0) - (ts(x.closedAt) ?? 0));
}

export interface TradeStats {
  n: number; wins: number; losses: number; winRate: number | null;
  avgWin: number | null; avgLoss: number | null; expectancy: number | null;
  realized: number | null; profitFactor: number | null;
  best: ClosedTrade | null; worst: ClosedTrade | null; avgHoldDays: number | null;
}

export function tradeStats(trades: readonly ClosedTrade[]): TradeStats {
  const scored = trades.filter((t) => t.pnl !== null);
  const wins = scored.filter((t) => (t.pnl ?? 0) > 0);
  const losses = scored.filter((t) => (t.pnl ?? 0) <= 0);
  const sum = (xs: readonly ClosedTrade[]) => xs.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const gw = sum(wins);
  const gl = -sum(losses);
  const holds = scored.filter((t) => t.holdDays !== null);
  const sorted = [...scored].sort((a, b) => (b.pnl ?? 0) - (a.pnl ?? 0));
  return {
    n: scored.length,
    wins: wins.length,
    losses: losses.length,
    winRate: scored.length ? wins.length / scored.length : null,
    avgWin: wins.length ? gw / wins.length : null,
    avgLoss: losses.length ? -gl / losses.length : null,
    expectancy: scored.length ? sum(scored) / scored.length : null,
    realized: scored.length ? sum(scored) : null,
    profitFactor: gl > 0 ? gw / gl : null,
    best: sorted[0] ?? null,
    worst: sorted.at(-1) ?? null,
    avgHoldDays: holds.length ? holds.reduce((s, t) => s + (t.holdDays ?? 0), 0) / holds.length : null,
  };
}

// ---------- curves ----------

export interface CurvePoint { date: string; nav: number; bench: number | null; /** SPY has a close stored for this exact session. */ benchExact: boolean; underwater: number }

/** Daily NAV vs SPY rebased to the same starting NAV, plus the underwater curve. */
export function deriveCurve(t: RawTables): CurvePoint[] {
  const days = dailyCloses(t.account_snapshots).filter((d) => d.date >= START_DATE);
  const spy = t.benchmark_closes
    .filter((b) => b.symbol === 'SPY' && num(b.close) !== null)
    .map((b) => ({ date: b.session_date.slice(0, 10), close: num(b.close) as number }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = days[0];
  const exact = new Set(spy.map((s) => s.date));
  const spyAt = (date: string): number | null => {
    let v: number | null = null;
    for (const s of spy) { if (s.date <= date) v = s.close; else break; }
    return v;
  };
  const base = first ? spyAt(first.date) : null;
  let peak = -Infinity;
  return days.map((d) => {
    peak = Math.max(peak, d.nav);
    const s = spyAt(d.date);
    return {
      date: d.date,
      nav: d.nav,
      bench: base && s !== null && first ? first.nav * (s / base) : null,
      benchExact: exact.has(d.date),
      underwater: d.nav / peak - 1,
    };
  });
}

// ---------- since you last looked ----------

export interface Seen { at: string; nav: number | null; lots: Record<string, { line: number | null; stage: RatchetTier | null }>; fillIds: string[]; lessonIds: string[]; narrationIds: string[] }

export function seenFrom(book: Book, lots: readonly Lot[], fills: readonly FillRow[], lessons: readonly RawLesson[], narration: readonly RawNarration[], at: string): Seen {
  return {
    at,
    nav: book.nav,
    lots: Object.fromEntries(lots.map((l) => [l.symbol, { line: l.line, stage: l.stage }])),
    fillIds: fills.slice(0, 60).map((f) => f.id),
    lessonIds: lessons.slice(0, 60).map((l) => String(l.id)),
    narrationIds: narration.slice(0, 80).map((n) => n.id),
  };
}

export interface SinceDiff {
  since: string;
  navDelta: number | null;
  opened: string[];
  closed: string[];
  lineMoves: Array<{ symbol: string; from: number | null; to: number | null }>;
  stageMoves: Array<{ symbol: string; from: RatchetTier | null; to: RatchetTier | null }>;
  newFills: FillRow[];
  newLessons: number;
  newNotes: number;
  quiet: boolean;
}

export function sinceDiff(prev: Seen | null, curr: Seen, fills: readonly FillRow[]): SinceDiff | null {
  if (!prev) return null;
  const pl = new Set(Object.keys(prev.lots));
  const cl = new Set(Object.keys(curr.lots));
  const opened = [...cl].filter((s) => !pl.has(s));
  const closed = [...pl].filter((s) => !cl.has(s));
  const lineMoves = [...cl].filter((s) => pl.has(s) && prev.lots[s]?.line !== curr.lots[s]?.line)
    .map((s) => ({ symbol: s, from: prev.lots[s]?.line ?? null, to: curr.lots[s]?.line ?? null }));
  const stageMoves = [...cl].filter((s) => pl.has(s) && prev.lots[s]?.stage !== curr.lots[s]?.stage)
    .map((s) => ({ symbol: s, from: prev.lots[s]?.stage ?? null, to: curr.lots[s]?.stage ?? null }));
  const seenFills = new Set(prev.fillIds);
  const newFills = fills.filter((f) => !seenFills.has(f.id) && (ts(f.at) ?? 0) > (ts(prev.at) ?? 0));
  const seenL = new Set(prev.lessonIds);
  const seenN = new Set(prev.narrationIds);
  const newLessons = curr.lessonIds.filter((id) => !seenL.has(id)).length;
  const newNotes = curr.narrationIds.filter((id) => !seenN.has(id)).length;
  const navDelta = prev.nav !== null && curr.nav !== null ? curr.nav - prev.nav : null;
  return {
    since: prev.at, navDelta, opened, closed, lineMoves, stageMoves, newFills, newLessons, newNotes,
    quiet: !opened.length && !closed.length && !lineMoves.length && !stageMoves.length && !newFills.length && !newLessons && !newNotes,
  };
}

// ---------- mind ----------

export interface Upcoming { symbol: string; date: string; kind: string; summary: string | null; held: boolean }

export function deriveUpcoming(t: RawTables, lots: readonly Lot[], now: number): Upcoming[] {
  const today = nyFmt.format(new Date(now));
  const held = new Set(lots.map((l) => l.symbol));
  const seen = new Set<string>();
  const out: Upcoming[] = [];
  for (const c of [...t.catalysts].sort((a, b) => a.event_date.localeCompare(b.event_date))) {
    if (c.event_date < today) continue;
    const key = c.symbol + c.event_date + c.catalyst_type;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ symbol: c.symbol, date: c.event_date, kind: c.catalyst_type, summary: c.summary, held: held.has(c.symbol) });
  }
  for (const l of lots) {
    if (l.nextReport && !out.some((u) => u.symbol === l.symbol && u.kind === 'earnings')) {
      out.push({ symbol: l.symbol, date: l.nextReport.slice(0, 10), kind: 'earnings', summary: null, held: true });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || Number(b.held) - Number(a.held));
}

export function activeRules(rules: readonly RawRule[]): RawRule[] {
  const rank = (s: string | null) => (s === 'in_force' || s === 'live' || s === 'active' ? 0 : s === 'trial' || s === 'shadow' || s === 'proposed' ? 1 : 2);
  return [...rules].sort((a, b) => rank(a.status) - rank(b.status) || (b.ruling_date ?? '').localeCompare(a.ruling_date ?? ''));
}

export function searchText(q: string, ...fields: Array<string | null | undefined>): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = fields.filter(Boolean).join(' ').toLowerCase();
  return needle.split(/\s+/).every((w) => hay.includes(w));
}

// ---------- lot timeline ----------

export interface TimelineEvent { at: string; kind: 'open' | 'fill' | 'note' | 'line' | 'close' | 'lesson'; title: string; body: string | null; pnl?: number | null }

export function lotTimeline(t: RawTables, symbol: string, fills: readonly FillRow[], episodeId?: string): TimelineEvent[] {
  const eps = t.position_episodes.filter((e) => e.symbol === symbol && (!episodeId || e.id === episodeId));
  const ids = new Set(eps.map((e) => e.id));
  const ev: TimelineEvent[] = [];
  for (const e of eps) {
    if (e.opened_at) ev.push({ at: e.opened_at, kind: 'open', title: 'Opened ' + symbol + (e.thesis_id ? ' · ' + e.thesis_id.replaceAll('_', ' ') : ''), body: e.invalidation_note });
  }
  for (const f of fills) {
    if (f.symbol !== symbol || (episodeId && f.episodeId && !ids.has(f.episodeId))) continue;
    ev.push({ at: f.at, kind: 'fill', title: (f.side === 'buy' ? 'Bought ' : 'Sold ') + trimQty(f.qty) + ' @ ' + (f.price === null ? 'no signal' : f.price.toFixed(2)), body: null });
  }
  for (const r of t.lot_risk_state) {
    if (r.symbol !== symbol || (episodeId && !ids.has(r.lot_id))) continue;
    const line = num(r.line_price);
    ev.push({ at: r.changed_at, kind: 'line', title: 'Line ' + (line === null ? 'no signal' : '$' + line.toFixed(2)) + ' · ' + (r.ratchet_stage ?? 'stage n/a'), body: r.line_reason });
  }
  for (const n of t.agent_narration) {
    if (n.kind === 'fill') continue; // fills table is canonical; narrated fills would double-count
    if (n.symbol === symbol || new RegExp('\\b' + symbol + '\\b').test(n.text)) ev.push({ at: n.ts, kind: 'note', title: humanizeKind(n.kind), body: n.text });
  }
  for (const o of t.trade_outcomes) {
    if (o.instrument !== symbol || !o.closed_at || (episodeId && o.source_id && o.source_id !== episodeId)) continue;
    ev.push({ at: o.closed_at, kind: 'close', title: 'Closed ' + symbol, body: o.exit_reason, pnl: num(o.realized_pnl) });
  }
  return ev.sort((a, b) => (ts(b.at) ?? 0) - (ts(a.at) ?? 0));
}

function humanizeKind(k: string): string {
  const t = k.replaceAll('_', ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : 'Note';
}

function trimQty(q: number): string {
  return q >= 100 ? q.toFixed(0) : q >= 1 ? q.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : q.toFixed(4);
}

// ---------- whole desk ----------

export interface Desk {
  raw: RawDesk;
  now: number;
  book: Book;
  lots: Lot[];
  lamps: RuleLamp[];
  fills: FillRow[];
  closed: ClosedTrade[];
  stats: TradeStats;
  curve: CurvePoint[];
  upcoming: Upcoming[];
  rules: RawRule[];
  lessons: RawLesson[];
  narration: RawNarration[];
  letterDates: string[];
}

export function deriveDesk(input: RawDesk, now: number): Desk {
  const raw = sanitize(input);
  const t = raw.tables;
  const book = deriveBook(t);
  const lots = deriveLots(t, now);
  const fills = deriveFills(t);
  const closed = deriveClosed(t);
  const lessons = [...t.research_lessons].sort((a, b) => (ts(b.created_at) ?? 0) - (ts(a.created_at) ?? 0));
  const narration = [...t.agent_narration].sort((a, b) => (ts(b.ts) ?? 0) - (ts(a.ts) ?? 0));
  const dates = new Set<string>();
  for (const d of dailyCloses(t.account_snapshots)) if (d.date >= START_DATE) dates.add(d.date);
  for (const f of fills) if (f.date) dates.add(f.date);
  for (const l of t.daily_letter) dates.add(l.session_date.slice(0, 10));
  return {
    raw, now, book, lots,
    lamps: deriveLamps(book, lots, t, now),
    fills, closed,
    stats: tradeStats(closed),
    curve: deriveCurve(t),
    upcoming: deriveUpcoming(t, lots, now),
    rules: activeRules(t.desk_rules),
    lessons, narration,
    letterDates: [...dates].sort().reverse(),
  };
}
