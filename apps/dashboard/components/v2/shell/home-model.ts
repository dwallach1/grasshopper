/**
 * Reads the 12/14 desk extract into the shell's view.
 * Every figure is a stored field. A missing field stays missing.
 * TODO(WS3): swap this reader for lib/desk-v2 selectors when they land.
 */

import { usEquitySession } from '@quantanamo/contracts/market-calendar';
import { z } from 'zod';

import {
  lightAgeLabel,
  pacificClock,
  pacificDate,
  pacificStamp,
  plainPercent,
  plainPercentTrimmed,
  signedMoney,
  signedPercent,
  unsignedMoney,
} from '../figure/format';
import { type IslandDraft, isBlockedSymbol, rankIsland } from '../island/priority';
import {
  compareDistance,
  filamentWidths,
  heightRatio,
  priceDistancePct,
  tipBreath,
  tipTemperature,
  type StageName,
  type TipTemperature,
} from './filament';
import { missingTrace, traced, type Traced } from './traced';

const StageSchema = z.string();

const ShellFixtureSchema = z.object({
  generated_at: z.string(),
  working_orders: z.number(),
  book: z.object({
    account_label: z.string(),
    observed_at: z.string(),
    last4: z.string(),
    current_nav: z.number(),
    starting_nav: z.number(),
    day_pnl: z.number(),
    day_pnl_note: z.string(),
    vs_start: z.number(),
    names: z.array(z.object({
      symbol: z.string(),
      quantity: z.number(),
      average_cost: z.number().nullable(),
      mark: z.number().nullable(),
    })),
  }),
  positions_open: z.array(z.object({
    id: z.string(),
    symbol: z.string(),
    status: z.string(),
    quantity: z.number(),
    average_cost: z.number().nullable(),
    invalidation_price: z.number().nullable(),
    closed_at: z.string().nullable(),
  })),
  lot_marks: z.array(z.object({
    lot_id: z.string(),
    symbol: z.string(),
    session_date: z.string(),
    close: z.number(),
    prev_close: z.number().nullable(),
    distance_to_stop_pct: z.number().nullable(),
    quantity: z.number().nullable(),
    ratchet_stage: StageSchema,
    line_price: z.number().nullable(),
  })),
  risk_state: z.array(z.object({
    lot_id: z.string(),
    symbol: z.string(),
    ratchet_stage: StageSchema,
    line_price: z.number().nullable(),
    line_reason: z.string().nullable(),
    is_earnings_hold: z.boolean().nullable(),
    changed_at: z.string().nullable(),
  })),
  book_daily_latest: z.object({
    steward: z.string(),
    session_date: z.string(),
    nav: z.number().nullable(),
    cash: z.number().nullable(),
    deployed_pct: z.number().nullable(),
    open_risk: z.number().nullable(),
    hwm: z.number().nullable(),
    drawdown_pct: z.number().nullable(),
    spy_close: z.number().nullable(),
    as_of: z.string().nullable(),
  }),
  book_daily_peak: z.object({
    session_date: z.string(),
    nav: z.number().nullable(),
    hwm: z.number().nullable(),
  }),
  watchdog: z.object({
    checked_at: z.string(),
    invalidation_breaches: z.number(),
    lots_missing_invalidation: z.number(),
    integrity_errors: z.number(),
    open_lots: z.number(),
  }),
  earnings: z.array(z.object({
    lot_id: z.string(),
    symbol: z.string(),
    report_date: z.string().nullable(),
    reported: z.boolean(),
  })),
  voice: z.array(z.object({
    kind: z.string(),
    at: z.string(),
    symbol: z.string().nullable(),
    detail: z.string(),
    ref_table: z.string(),
    ref_id: z.string(),
  })),
  letter: z.object({
    session_date: z.string(),
    published_at: z.string().nullable(),
    body: z.string(),
  }).nullable(),
});

export type ShellFixture = z.infer<typeof ShellFixtureSchema>;

export type FigureTone = 'primary' | 'ember' | 'lumen' | 'neutral';

export type ShellFigure = {
  id: string;
  text: string;
  tone: FigureTone;
  trace: Traced<number>;
};

export type LampState = 'held' | 'broken' | 'missing';

export type RuleLamp = {
  id: string;
  label: string;
  detail: string;
  state: LampState;
  trace: Traced<number>;
};

export type FilamentView = {
  symbol: string;
  distancePct: number | null;
  height: number;
  prevHeight: number | null;
  costHeight: number | null;
  costBelow: boolean;
  widthPx: number;
  temperature: TipTemperature;
  breath: boolean;
  stage: StageName;
  gateDays: number | null;
  gateSeat: boolean;
  capped: boolean;
  slot: number;
  trace: Traced<number>;
};

export type VoiceView = {
  glyph: string;
  text: string;
  timeLabel: string;
  trace: Traced<string>;
};

export type LetterView = {
  label: string;
  href: string;
  body: string;
  trace: Traced<string>;
};

export type IslandView = IslandDraft & {
  trace: Traced<string>;
};

export type ShellHome = {
  steward: string;
  last4: string;
  generatedAt: string;
  observedLabel: string;
  lightAge: string;
  sessionWord: string;
  nav: ShellFigure;
  day: ShellFigure;
  sinceStart: ShellFigure;
  fromPeak: ShellFigure;
  spy: Traced<number>;
  filaments: FilamentView[];
  summary: string;
  lamps: RuleLamp[];
  heldLabel: string;
  voice: VoiceView[];
  letter: LetterView | null;
  island: IslandView[];
  peakHref: string;
  nearestX: number;
};

type NameRow = ShellFixture['book']['names'][number];
type PositionRow = ShellFixture['positions_open'][number];
type MarkRow = ShellFixture['lot_marks'][number];
type RiskRow = ShellFixture['risk_state'][number];
type EarningRow = ShellFixture['earnings'][number];

type JoinedLot = {
  symbol: string;
  position: PositionRow;
  name: NameRow;
  mark: MarkRow | null;
  risk: RiskRow | null;
  earning: EarningRow | null;
  distancePct: number | null;
  weight: number;
};

const OPEN_MINUTES = 9 * 60 + 30;

export function readShellHome(input: ShellFixture): ShellHome {
  const fixture = ShellFixtureSchema.parse(input);
  return projectHome(fixture);
}

function projectHome(fixture: ShellFixture): ShellHome {
  const book = fixture.book;
  const daily = fixture.book_daily_latest;
  const observedAt = book.observed_at;
  const sessionDate = daily.session_date;
  const lots = joinLots(fixture);
  const widths = filamentWidths(lots.map((lot) => lot.weight));
  const filaments = lots.map((lot, index) => toFilament(lot, widths[index] ?? 2, index, sessionDate));
  const lamps = buildLamps(fixture, lots);
  const island = buildIsland(fixture, filaments, lamps);
  const nav = daily.nav ?? book.current_nav;
  const fromPeak = daily.drawdown_pct;
  const sinceRatio = book.starting_nav === 0 ? null : (book.vs_start / book.starting_nav) * 100;

  return {
    steward: daily.steward.toUpperCase(),
    last4: book.last4,
    generatedAt: fixture.generated_at,
    observedLabel: pacificStamp(observedAt),
    lightAge: lightAgeLabel(observedAt, fixture.generated_at),
    sessionWord: sessionWord(Date.parse(fixture.generated_at)),
    nav: figure('nav', unsignedMoney(nav), 'primary', traced(nav, 'book.current_nav', sessionDate, observedAt)),
    day: figure('day', signedMoney(book.day_pnl), toneFor(book.day_pnl), traced(book.day_pnl, 'book.day_pnl', sessionDate, observedAt)),
    sinceStart: sinceRatio === null
      ? figure('since', 'no signal', 'neutral', missingTrace('book.vs_start', 'starting nav missing'))
      : figure('since', signedPercent(sinceRatio), toneFor(sinceRatio), traced(sinceRatio, 'book.vs_start / book.starting_nav', sessionDate, observedAt)),
    fromPeak: fromPeak === null
      ? figure('peak', 'no signal', 'neutral', missingTrace('book_daily_state.drawdown_pct', 'not stored'))
      : figure('peak', signedPercent(-fromPeak), toneFor(-fromPeak), traced(fromPeak, 'book_daily_state.drawdown_pct', sessionDate, daily.as_of ?? observedAt)),
    spy: daily.spy_close === null
      ? missingTrace('book_daily_state.spy_close', 'not stored for this session')
      : traced(daily.spy_close, 'book_daily_state.spy_close', sessionDate, daily.as_of ?? observedAt),
    filaments,
    summary: summaryFor(filaments),
    lamps,
    heldLabel: heldLabel(lamps),
    voice: fixture.voice.slice(0, 2).map((row) => ({
      glyph: row.kind === 'decision' ? '○' : '◇',
      text: row.detail,
      timeLabel: pacificClock(row.at),
      trace: traced(row.detail, row.ref_table, row.ref_id, row.at),
    })),
    letter: fixture.letter === null ? null : {
      label: pacificDate(fixture.letter.session_date),
      href: `/letter/${fixture.letter.session_date}?ui=v2`,
      body: fixture.letter.body,
      trace: traced(fixture.letter.body, 'daily_letter', fixture.letter.session_date, fixture.letter.published_at ?? observedAt),
    },
    island,
    peakHref: `/tide?at=${fixture.book_daily_peak.session_date}&ui=v2`,
    nearestX: filaments.length === 0 ? 50 : ((filaments[0]?.slot ?? 0) + 0.5) / filaments.length * 100,
  };
}

function figure(id: string, text: string, tone: FigureTone, trace: Traced<number>): ShellFigure {
  return { id, text, tone, trace };
}

function toneFor(value: number): FigureTone {
  if (value < 0) return 'ember';
  if (value > 0) return 'lumen';
  return 'neutral';
}

function joinLots(fixture: ShellFixture): JoinedLot[] {
  const names = new Map(fixture.book.names.map((name) => [name.symbol, name]));
  const marks = new Map(fixture.lot_marks.map((mark) => [mark.lot_id, mark]));
  const risks = new Map(fixture.risk_state.map((risk) => [risk.lot_id, risk]));
  const earnings = new Map(fixture.earnings.map((row) => [row.lot_id, row]));
  const nav = fixture.book.current_nav;
  const joined: JoinedLot[] = [];
  for (const position of fixture.positions_open) {
    if (position.status !== 'open') continue;
    if (position.closed_at !== null) continue;
    if (isBlockedSymbol(position.symbol)) continue;
    const name = names.get(position.symbol);
    if (!name) continue;
    const mark = marks.get(position.id) ?? null;
    const distance = distanceFor(mark, name.mark, position.invalidation_price);
    const markPrice = name.mark;
    const weight = markPrice === null || nav === 0 ? 0 : (name.quantity * markPrice) / nav;
    joined.push({
      symbol: position.symbol,
      position,
      name,
      mark,
      risk: risks.get(position.id) ?? null,
      earning: earnings.get(position.id) ?? null,
      distancePct: distance,
      weight,
    });
  }
  joined.sort((left, right) => compareDistance(
    left.distancePct ?? Number.POSITIVE_INFINITY,
    left.symbol,
    right.distancePct ?? Number.POSITIVE_INFINITY,
    right.symbol,
  ));
  return joined;
}

function distanceFor(mark: MarkRow | null, bookMark: number | null, line: number | null): number | null {
  if (mark?.distance_to_stop_pct !== null && mark?.distance_to_stop_pct !== undefined) {
    return mark.distance_to_stop_pct;
  }
  if (bookMark === null || line === null) return null;
  return priceDistancePct(bookMark, line);
}

function toFilament(lot: JoinedLot, widthPx: number, slot: number, sessionDate: string): FilamentView {
  const distance = lot.distancePct;
  const line = lot.mark?.line_price ?? lot.position.invalidation_price;
  const prev = lot.mark?.prev_close ?? null;
  const cost = lot.name.average_cost;
  const prevDistance = prev !== null && line !== null ? priceDistancePct(prev, line) : null;
  const costDistance = cost !== null && line !== null ? priceDistancePct(cost, line) : null;
  const observed = lot.mark?.session_date ?? sessionDate;
  const gateDays = gateDaysFor(lot.earning, sessionDate);
  const signed = distance === null || distance === 0 ? 0 : Math.sign(distance);
  return {
    symbol: lot.symbol,
    distancePct: distance,
    height: distance === null ? 0 : heightRatio(distance) * signed,
    prevHeight: prevDistance === null ? null : heightRatio(prevDistance) * Math.sign(prevDistance === 0 ? 1 : prevDistance),
    costHeight: costDistance === null ? null : heightRatio(costDistance) * Math.sign(costDistance === 0 ? 1 : costDistance),
    costBelow: costDistance !== null && costDistance < 0,
    widthPx,
    temperature: distance === null ? 'neutral' : tipTemperature(distance),
    breath: distance !== null && tipBreath(distance),
    stage: stageName(lot.mark?.ratchet_stage),
    gateDays,
    gateSeat: lot.risk?.is_earnings_hold === true,
    capped: distance !== null && distance >= 12,
    slot,
    trace: distance === null
      ? missingTrace('lot_daily_marks.distance_to_stop_pct', 'not stored')
      : traced(distance, 'lot_daily_marks.distance_to_stop_pct', lot.position.id, observed),
  };
}

function stageName(value: string | undefined): StageName {
  if (value === 'none' || value === 'cost' || value === 'trail' || value === 'half_sold') return value;
  return 'none';
}

function gateDaysFor(earning: EarningRow | null, sessionDate: string): number | null {
  if (earning === null || earning.reported || earning.report_date === null) return null;
  const from = Date.parse(`${sessionDate}T00:00:00Z`);
  const to = Date.parse(`${earning.report_date}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const days = Math.round((to - from) / 86_400_000);
  if (days < 0) return null;
  return days;
}

function buildLamps(fixture: ShellFixture, lots: JoinedLot[]): RuleLamp[] {
  const daily = fixture.book_daily_latest;
  const watch = fixture.watchdog;
  const session = daily.session_date;
  const asOf = daily.as_of ?? fixture.book.observed_at;
  const deployed = daily.deployed_pct;
  const openRisk = daily.open_risk;
  const nav = daily.nav ?? fixture.book.current_nav;
  const holds = lots.filter((lot) => lot.risk?.is_earnings_hold === true).length;
  const openCount = lots.length;

  return [
    bandLamp(deployed, session, asOf),
    riskLamp(openRisk, nav, session, asOf),
    countLamp('lines', 'Every lot has a line', watch.lots_missing_invalidation, openCount, 'v_ledger_watchdog.lots_missing_invalidation', watch.checked_at, 'lines'),
    countLamp('breaches', 'No unhandled breaches', watch.invalidation_breaches, null, 'v_ledger_watchdog.invalidation_breaches', watch.checked_at, 'breaches'),
    lotCapLamp(openCount, session, fixture.book.observed_at),
    seatLamp(holds, fixture),
    countLamp('integrity', 'Ledger integrity', watch.integrity_errors, null, 'v_ledger_watchdog.integrity_errors', watch.checked_at, 'integrity'),
  ];
}

function bandLamp(deployed: number | null, session: string, asOf: string): RuleLamp {
  if (deployed === null) {
    return lamp('deployed', 'Deployment in band', 'no signal', 'missing', missingTrace('book_daily_state.deployed_pct', 'not stored'));
  }
  const inside = deployed >= 60 && deployed <= 80;
  return lamp(
    'deployed',
    'Deployment in band',
    `deployed ${deployed.toFixed(1)}% (60–80)`,
    inside ? 'held' : 'broken',
    traced(deployed, 'book_daily_state.deployed_pct', session, asOf),
  );
}

function riskLamp(openRisk: number | null, nav: number, session: string, asOf: string): RuleLamp {
  if (openRisk === null) {
    return lamp('risk', 'Risk budget', 'no signal', 'missing', missingTrace('book_daily_state.open_risk', 'not stored'));
  }
  const cap = nav * 0.1;
  return lamp(
    'risk',
    'Risk budget',
    `risk ${unsignedMoney(openRisk)} / 10%`,
    openRisk <= cap ? 'held' : 'broken',
    traced(openRisk, 'book_daily_state.open_risk', session, asOf),
  );
}

function countLamp(
  id: string,
  label: string,
  count: number,
  openCount: number | null,
  source: string,
  checkedAt: string,
  kind: 'lines' | 'breaches' | 'integrity',
): RuleLamp {
  const held = count === 0;
  let detail = `${kind} ${count}`;
  if (kind === 'lines' && openCount !== null) detail = `lines ${openCount - count}/${openCount}`;
  if (kind === 'integrity') detail = count === 0 ? 'integrity 0' : `integrity ${count} errors`;
  if (kind === 'breaches') detail = `breaches ${count}`;
  return lamp(id, label, detail, held ? 'held' : 'broken', traced(count, source, checkedAt, checkedAt));
}

function lotCapLamp(openCount: number, session: string, observedAt: string): RuleLamp {
  return lamp(
    'lots',
    'Lot cap',
    `lots ${openCount}/8`,
    openCount <= 8 ? 'held' : 'broken',
    traced(openCount, 'positions.status=open', session, observedAt),
  );
}

function seatLamp(holds: number, fixture: ShellFixture): RuleLamp {
  const changed = fixture.risk_state.find((row) => row.changed_at !== null)?.changed_at ?? fixture.book.observed_at;
  return lamp(
    'seats',
    'Earnings seats',
    `seats ${holds}/2`,
    holds <= 2 ? 'held' : 'broken',
    traced(holds, 'lot_risk_state.is_earnings_hold', fixture.book_daily_latest.session_date, changed),
  );
}

function lamp(id: string, label: string, detail: string, state: LampState, trace: Traced<number>): RuleLamp {
  return { id, label, detail, state, trace };
}

function heldLabel(lamps: readonly RuleLamp[]): string {
  const held = lamps.filter((item) => item.state === 'held').length;
  return `rules held ${held}/${lamps.length}`;
}

function buildIsland(fixture: ShellFixture, filaments: readonly FilamentView[], lamps: readonly RuleLamp[]): IslandView[] {
  const drafts: IslandView[] = [];
  if (fixture.working_orders > 0) {
    drafts.push(islandDraft({
      kind: 'order',
      text: `${fixture.working_orders} order working`,
      glyph: 'order',
      assertive: false,
      symbol: null,
      openLot: true,
      trace: traced(String(fixture.working_orders), 'trade_intents.status', fixture.book_daily_latest.session_date, fixture.generated_at),
    }));
  }
  for (const filament of filaments) {
    const distance = filament.distancePct;
    if (distance === null) continue;
    if (distance < 0) {
      drafts.push(islandDraft({
        kind: 'breach',
        text: `${filament.symbol} under its line`,
        glyph: 'breach',
        assertive: true,
        symbol: filament.symbol,
        openLot: true,
        trace: filamentTrace(filament),
      }));
    } else if (distance < 1) {
      drafts.push(islandDraft({
        kind: 'near-line',
        text: `${filament.symbol} ${plainPercent(distance)} above line`,
        glyph: 'near',
        assertive: false,
        symbol: filament.symbol,
        openLot: true,
        trace: filamentTrace(filament),
      }));
    }
    if (filament.gateDays !== null && filament.gateDays <= 1) {
      drafts.push(islandDraft({
        kind: 'earnings',
        text: `${filament.symbol} reports in ${filament.gateDays}d`,
        glyph: 'scan',
        assertive: false,
        symbol: filament.symbol,
        openLot: true,
        trace: filamentTrace(filament),
      }));
    }
  }
  const generated = Date.parse(fixture.generated_at);
  if (usEquitySession(generated).status === 'open') {
    const ageMin = Math.round((generated - Date.parse(fixture.book.observed_at)) / 60_000);
    if (ageMin > 15) {
      drafts.push(islandDraft({
        kind: 'stale',
        text: `Light age ${ageMin}m`,
        glyph: 'scan',
        assertive: false,
        symbol: null,
        openLot: true,
        trace: traced(String(ageMin), 'book.observed_at', fixture.book_daily_latest.session_date, fixture.book.observed_at),
      }));
    }
  }
  for (const item of lamps) {
    if (item.state !== 'broken') continue;
    drafts.push(islandDraft({
      kind: 'rule',
      text: item.detail,
      glyph: 'rule',
      assertive: false,
      symbol: null,
      openLot: true,
      trace: traced(item.detail, item.trace.source, item.trace.rowId ?? item.id, item.trace.observedAt ?? fixture.generated_at),
    }));
  }
  drafts.push(islandDraft({
    kind: 'session',
    text: sessionSentence(generated),
    glyph: 'closed',
    assertive: false,
    symbol: null,
    openLot: true,
    trace: traced(sessionWord(generated), 'market calendar', fixture.book_daily_latest.session_date, fixture.generated_at),
  }));
  const ranked = rankIsland(drafts);
  return ranked.map((draft) => {
    const found = drafts.find((item) => item.kind === draft.kind && item.text === draft.text);
    return found ?? islandDraft({ ...draft, trace: traced(draft.text, 'island', draft.kind, fixture.generated_at) });
  });
}

function filamentTrace(filament: FilamentView): Traced<string> {
  if (filament.trace.value === null) {
    return missingTrace(filament.trace.source, filament.trace.missingReason ?? 'not stored');
  }
  return traced(plainPercentTrimmed(filament.trace.value), filament.trace.source, filament.trace.rowId ?? filament.symbol, filament.trace.observedAt ?? '');
}

function islandDraft(draft: IslandView): IslandView {
  return draft;
}

function summaryFor(filaments: readonly FilamentView[]): string {
  const known = filaments.filter((item) => item.distancePct !== null);
  const nearest = known[0];
  const farthest = known[known.length - 1];
  if (!nearest || !farthest || nearest.distancePct === null || farthest.distancePct === null) {
    return `${filaments.length} lots. Distance not stored.`;
  }
  const nearWord = nearest.distancePct < 0 ? 'below its line' : 'above its line';
  const farWord = farthest.distancePct < 0 ? 'below its line' : 'above its line';
  return `${filaments.length} lots. Nearest ${nearest.symbol}, ${plainPercent(nearest.distancePct)} ${nearWord}. Farthest ${farthest.symbol}, ${plainPercent(farthest.distancePct)} ${farWord}.`;
}

function sessionWord(ms: number): string {
  const status = usEquitySession(ms).status;
  if (status === 'open') return 'open';
  if (status === 'pre_open') return 'pre';
  return 'closed';
}

function sessionSentence(ms: number): string {
  const status = usEquitySession(ms).status;
  if (status === 'open') return 'Market open';
  const next = nextRegularOpen(ms);
  if (next === null) return 'Market closed';
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
  }).format(new Date(next)).replace(',', '');
  return `Closed · opens ${when} PT`;
}

function nextRegularOpen(fromMs: number): number | null {
  const start = zonedDate(fromMs, 'America/New_York');
  for (let day = 0; day < 12; day += 1) {
    const date = shiftUtcDate(start, day);
    const openMs = utcForZoneMinutes(date, OPEN_MINUTES, 'America/New_York');
    if (openMs <= fromMs) continue;
    if (usEquitySession(openMs).status === 'open') return openMs;
  }
  return null;
}

function zonedDate(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function shiftUtcDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map((part) => Number(part));
  const utc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) + days * 86_400_000;
  return new Date(utc).toISOString().slice(0, 10);
}

function utcForZoneMinutes(isoDate: string, minutes: number, timeZone: string): number {
  const [year, month, day] = isoDate.split('-').map((part) => Number(part));
  let utc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 14, 30);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utc));
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    const haveDate = `${get('year')}-${get('month')}-${get('day')}`;
    const haveMinutes = Number(get('hour')) * 60 + Number(get('minute'));
    const want = Date.parse(`${isoDate}T00:00:00Z`);
    const have = Date.parse(`${haveDate}T00:00:00Z`);
    utc += want - have + (minutes - haveMinutes) * 60_000;
  }
  return utc;
}

export function shownSymbol(symbol: string, status: string, closedAt: string | null): boolean {
  if (isBlockedSymbol(symbol)) return false;
  if (status !== 'open') return false;
  return closedAt === null;
}
