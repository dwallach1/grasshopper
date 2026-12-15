/**
 * Home, lot, and Tide view-models from the trimmed snapshot.
 * TODO(WS3): island priority, constitution, and since-you-looked belong in
 * `lib/desk-v2`. This oracle copies the bible's rules so the suite can grade
 * before those modules land. It does not invent a level.
 */

import { formatUsd } from '../../../lib/money-units';
import type { DeskFixture } from './schema';
import { readStage, tipTemp, traced, type RatchetStage, type TipTemp, type Traced } from './traced';

export const SESSION_DATE = '2026-12-14';
export const OPEN_SYMBOLS = ['AAPL', 'AMGN', 'AVGO', 'COST', 'DIS', 'JNJ', 'MCK', 'MCO'] as const;

/** v1 defects. They must not render on the live home. */
export const CLOSED_HOME_SYMBOLS = [
  'CIFR',
  'VEEV',
  'URBN',
  'ROL',
  'RMBS',
  'RDDT',
  'RBRK',
  'PANW',
  'OLLI',
  'CEG',
] as const;

export type LampState = 'held' | 'broken' | 'no-signal';

export type Lamp = {
  id: string;
  label: string;
  detail: string;
  state: LampState;
};

export type VoiceLine = {
  glyph: string;
  text: string;
  time: string;
  rowId: string;
  source: string;
};

export type ClosePoint = {
  sessionDate: string;
  close: number;
};

export type Strand = {
  symbol: string;
  distancePct: number | null;
  prevDistancePct: number | null;
  weight: number | null;
  stage: RatchetStage | null;
  gateDays: number | null;
  gateSeat: boolean | null;
  costDistancePct: number | null;
  linePrice: number | null;
  mark: number | null;
  close: number | null;
  pnl: number | null;
  rowId: string | null;
  daysHeld: number | null;
  temp: TipTemp;
  closes: readonly ClosePoint[];
  distance: Traced<number>;
};

export type HomeModel = {
  navLabel: string;
  todayLabel: string;
  peakLabel: string;
  sinceStartLabel: string;
  island: string;
  identity: string;
  closedLabel: string;
  observedLabel: string;
  lamps: readonly Lamp[];
  heldCount: number;
  missingLamps: number;
  sinceLabel: string;
  voice: readonly VoiceLine[];
  letterDate: string;
  letterExcerpt: string;
  letterBody: string;
  strands: readonly Strand[];
  summary: string;
  spyNote: string;
  totals: readonly string[];
  lightX: number;
};

export type LotSheet = {
  symbol: string;
  markLabel: string;
  closeLabel: string;
  lineLabel: string;
  pnlLabel: string;
  stageLabel: string;
  thesis: string;
  falsifier: string;
  lineNote: string;
  fillLabel: string;
  truthRows: readonly string[];
  spark: readonly ClosePoint[];
  linePrice: number | null;
};

export type TideFrame = {
  id: 'start' | 'hwm' | 'today';
  title: string;
  navLabel: string;
  caption: string;
  strands: readonly Strand[];
  card: readonly string[];
  excerpt: string;
  historical: boolean;
};

function signedUsd(value: number): string {
  const body = formatUsd(Math.abs(value));
  if (value < 0) return `−${body}`;
  if (value > 0) return `+${body}`;
  return body;
}

function signedPct(value: number, digits: number): string {
  const body = `${Math.abs(value).toFixed(digits)}%`;
  if (value < 0) return `−${body}`;
  if (value > 0) return `+${body}`;
  return body;
}

function percentPoints(value: number): string {
  return `${value.toFixed(2)}%`;
}

export function daysBetween(earlier: string, later: string): number | null {
  const start = Date.parse(`${earlier}T00:00:00Z`);
  const end = Date.parse(`${later}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

function pacificClock(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function weekday(sessionDate: string): string | null {
  const date = new Date(`${sessionDate}T20:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    weekday: 'short',
  }).format(date);
}

function monthDay(sessionDate: string): string | null {
  const date = new Date(`${sessionDate}T20:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function distanceFrom(mark: number | null, line: number | null): number | null {
  if (mark === null || line === null || !(mark > 0)) return null;
  return ((mark - line) / mark) * 100;
}

function lamp(id: string, label: string, detail: string, state: LampState): Lamp {
  return { id, label, detail, state };
}

function bandLamp(deployed: number | null): Lamp {
  if (deployed === null) return lamp('deployment', 'deployed', 'no signal', 'no-signal');
  const held = deployed >= 60 && deployed <= 80;
  return lamp(
    'deployment',
    'deployed',
    `${deployed.toFixed(1)}% (60–80)`,
    held ? 'held' : 'broken',
  );
}

function riskLamp(openRisk: number | null, nav: number): Lamp {
  if (openRisk === null || !(nav > 0)) return lamp('risk', 'risk', 'no signal', 'no-signal');
  const cap = nav * 0.1;
  const held = openRisk <= cap;
  return lamp('risk', 'risk', `${formatUsd(openRisk)} / 10%`, held ? 'held' : 'broken');
}

function seatsLamp(seats: readonly (boolean | null)[]): Lamp {
  if (seats.some((seat) => seat === null)) return lamp('seats', 'seats', 'no signal', 'no-signal');
  const heldCount = seats.filter((seat) => seat === true).length;
  return lamp('seats', 'seats', `${heldCount}/2`, heldCount <= 2 ? 'held' : 'broken');
}

function buildLamps(fixture: DeskFixture, today: DeskFixture['book_daily']['rows'][number] | undefined): Lamp[] {
  const watchdog = fixture.watchdog;
  const sourced = watchdog.available;
  const lines: Lamp = sourced
    ? lamp(
        'lines',
        'lines',
        `${fixture.positions.length - watchdog.lots_missing_invalidation}/${fixture.positions.length}`,
        watchdog.lots_missing_invalidation === 0 ? 'held' : 'broken',
      )
    : lamp('lines', 'lines', 'no signal', 'no-signal');
  const breaches: Lamp = sourced
    ? lamp(
        'breaches',
        'breaches',
        String(watchdog.invalidation_breaches),
        watchdog.invalidation_breaches === 0 ? 'held' : 'broken',
      )
    : lamp('breaches', 'breaches', 'no signal', 'no-signal');
  const lots: Lamp = sourced
    ? lamp(
        'lots',
        'lots',
        `${watchdog.open_lots}/8`,
        watchdog.open_lots <= 8 ? 'held' : 'broken',
      )
    : lamp('lots', 'lots', 'no signal', 'no-signal');
  const integrity: Lamp = sourced
    ? lamp(
        'integrity',
        'integrity',
        `${watchdog.integrity_errors} errors`,
        watchdog.integrity_errors === 0 ? 'held' : 'broken',
      )
    : lamp('integrity', 'integrity', 'no signal', 'no-signal');
  const seats = fixture.risk_state.rows.map((row) => row.is_earnings_hold);
  return [
    bandLamp(today?.deployed_pct ?? null),
    riskLamp(today?.open_risk ?? null, fixture.book.current_nav),
    lines,
    breaches,
    lots,
    seatsLamp(seats),
    integrity,
  ];
}

type EarningsGate = {
  days: number | null;
  seat: boolean | null;
};

function soonestGate(fixture: DeskFixture, symbol: string): EarningsGate {
  const future = fixture.earnings
    .filter((row) => row.symbol === symbol && row.reported === false && row.report_date !== null)
    .map((row) => daysBetween(SESSION_DATE, row.report_date ?? ''))
    .filter((days): days is number => days !== null && days >= 0)
    .sort((left, right) => left - right);
  const risk = fixture.risk_state.rows.find((row) => row.symbol === symbol);
  return { days: future[0] ?? null, seat: risk ? risk.is_earnings_hold : null };
}

function historyFor(fixture: DeskFixture, symbol: string): ClosePoint[] {
  return fixture.lot_history
    .filter((row) => row.symbol === symbol)
    .map((row) => ({ sessionDate: row.session_date, close: row.close }))
    .sort((left, right) => left.sessionDate.localeCompare(right.sessionDate));
}

function homeStrands(fixture: DeskFixture): Strand[] {
  const nav = fixture.book.current_nav;
  const open = new Set(
    fixture.positions.filter((position) => position.status === 'open').map((position) => position.symbol),
  );
  return fixture.book.names
    .filter((name) => open.has(name.symbol))
    .map((name) => {
      const mark = fixture.lot_marks.rows.find((row) => row.symbol === name.symbol);
      const position = fixture.positions.find((row) => row.symbol === name.symbol && row.status === 'open');
      const gate = soonestGate(fixture, name.symbol);
      const distance = mark ? mark.distance_to_stop_pct : null;
      const line = mark ? mark.line_price : null;
      const prev =
        mark && mark.prev_close !== null && line !== null ? distanceFrom(mark.prev_close, line) : null;
      const cost =
        line !== null && name.mark > 0 && name.average_cost > 0
          ? ((name.average_cost - line) / name.mark) * 100
          : null;
      const weight = nav > 0 ? (name.quantity * name.mark) / nav : null;
      const opened = position ? position.opened_at.slice(0, 10) : null;
      return {
        symbol: name.symbol,
        distancePct: distance,
        prevDistancePct: prev,
        weight,
        stage: mark ? readStage(mark.ratchet_stage) : null,
        gateDays: gate.days,
        gateSeat: gate.seat,
        costDistancePct: cost,
        linePrice: line,
        mark: name.mark,
        close: mark ? mark.close : null,
        pnl: name.pnl,
        rowId: mark ? mark.lot_id : null,
        daysHeld: opened ? daysBetween(opened, SESSION_DATE) : null,
        temp: tipTemp(distance),
        closes: historyFor(fixture, name.symbol),
        distance: traced(
          distance,
          fixture.lot_marks.source,
          mark ? mark.lot_id : null,
          fixture.lot_marks.as_of,
          distance === null ? 'no session mark' : fixture.lot_marks.missing_reason,
        ),
      };
    });
}

function voiceLines(fixture: DeskFixture): VoiceLine[] {
  return [...fixture.thoughts]
    .sort((left, right) => {
      if (left.at !== right.at) return right.at.localeCompare(left.at);
      return Number(right.ref_id) - Number(left.ref_id);
    })
    .slice(0, 2)
    .map((thought) => ({
      glyph: '◇',
      text: thought.detail,
      time: pacificClock(thought.at) ?? 'no signal',
      rowId: thought.ref_id,
      source: thought.ref_table,
    }));
}

function spyNote(fixture: DeskFixture): string {
  const early = fixture.book_daily.rows.find((row) => row.session_date === '2026-08-24');
  const late = fixture.book_daily.rows.find((row) => row.session_date === '2026-12-11');
  if (!early || !late || early.spy_close === null || late.spy_close === null || !(early.spy_close > 0)) {
    return 'SPY no signal';
  }
  const spy = ((late.spy_close - early.spy_close) / early.spy_close) * 100;
  const book = ((late.nav - early.nav) / early.nav) * 100;
  return `SPY ${signedPct(spy, 2)} · book ${signedPct(book, 2)} · Aug 24–Dec 11`;
}

function islandSentence(strands: readonly Strand[], market: string): string {
  const breach = strands
    .filter((strand) => strand.distancePct !== null && strand.distancePct < 0)
    .sort((left, right) => (left.distancePct ?? 0) - (right.distancePct ?? 0));
  const breached = breach[0];
  if (breached && breached.distancePct !== null) {
    return `${breached.symbol} ${percentPoints(Math.abs(breached.distancePct))} under line`;
  }
  const near = strands
    .filter((strand) => strand.distancePct !== null && strand.distancePct >= 0 && strand.distancePct < 1)
    .sort((left, right) => (left.distancePct ?? 0) - (right.distancePct ?? 0));
  const closest = near[0];
  if (closest && closest.distancePct !== null) {
    return `${closest.symbol} ${percentPoints(closest.distancePct)} above line`;
  }
  const gate = strands
    .filter((strand) => strand.gateDays !== null && strand.gateDays <= 1)
    .sort((left, right) => (left.gateDays ?? 0) - (right.gateDays ?? 0));
  const soon = gate[0];
  if (soon && soon.gateDays !== null) return `${soon.symbol} reports in ${soon.gateDays}d`;
  return market;
}

function summary(strands: readonly Strand[]): string {
  const ranked = strands
    .filter((strand) => strand.distancePct !== null)
    .sort((left, right) => (left.distancePct ?? 0) - (right.distancePct ?? 0));
  const nearest = ranked[0];
  const farthest = ranked[ranked.length - 1];
  if (!nearest || !farthest || nearest.distancePct === null || farthest.distancePct === null) {
    return `${strands.length} lots. Distance no signal.`;
  }
  return `${strands.length} lots. Nearest ${nearest.symbol}, ${percentPoints(nearest.distancePct)} above its line. Farthest ${farthest.symbol}, ${percentPoints(farthest.distancePct)}.`;
}

function dayStrands(day: DeskFixture['book_daily']['rows'][number]): Strand[] {
  return day.open_lots.map((lot) => {
    const distance = distanceFrom(lot.mark, lot.line);
    const weight = day.nav > 0 ? (lot.qty * lot.mark) / day.nav : null;
    return {
      symbol: lot.symbol,
      distancePct: distance,
      prevDistancePct: null,
      weight,
      stage: readStage(lot.stage),
      gateDays: null,
      gateSeat: null,
      costDistancePct: null,
      linePrice: lot.line,
      mark: lot.mark,
      close: lot.mark,
      pnl: null,
      rowId: null,
      daysHeld: null,
      temp: tipTemp(distance),
      closes: [],
      distance: traced(
        distance,
        'book_daily_state',
        null,
        day.session_date,
        distance === null ? 'line not stored' : null,
      ),
    };
  });
}

export function buildHome(fixture: DeskFixture): HomeModel {
  const strands = homeStrands(fixture).sort((left, right) => {
    if (left.distancePct === null && right.distancePct === null) return left.symbol.localeCompare(right.symbol);
    if (left.distancePct === null) return 1;
    if (right.distancePct === null) return -1;
    if (left.distancePct !== right.distancePct) return (left.distancePct ?? 0) - (right.distancePct ?? 0);
    return left.symbol.localeCompare(right.symbol);
  });
  const today = fixture.book_daily.rows.find((row) => row.session_date === SESSION_DATE);
  const lamps = buildLamps(fixture, today);
  const nav = fixture.book.current_nav;
  const start = fixture.book.starting_nav;
  const sincePct = start > 0 ? ((nav - start) / start) * 100 : null;
  const peak = today ? today.drawdown_pct : null;
  const voice = voiceLines(fixture);
  const lightX = 12;
  const day = weekday(SESSION_DATE);
  const totals = [
    `Since Aug 23: ${signedUsd(fixture.book.vs_start)} (${sincePct === null ? 'no signal' : signedPct(sincePct, 2)})`,
    spyNote(fixture),
    `Peak ${formatUsd(today?.hwm ?? fixture.letter.numbers.hwm)}`,
    `${fixture.scorecard.trades} trades · ${fixture.scorecard.wins} wins`,
  ];
  return {
    navLabel: formatUsd(nav),
    todayLabel: `${signedUsd(fixture.book.day_pnl)} today`,
    peakLabel: peak === null ? 'from peak no signal' : `${signedPct(-peak, 2)} from peak`,
    sinceStartLabel: sincePct === null ? 'since start no signal' : `${signedPct(sincePct, 2)} since start`,
    island: islandSentence(strands, 'Market closed'),
    identity: `QUANTANAMO · ${fixture.book.last4}`,
    closedLabel: day ? `as of close ${day} 1:00 PM PT` : 'as of close',
    observedLabel: pacificClock(fixture.account.observed_at) ?? 'no signal',
    lamps,
    heldCount: lamps.filter((item) => item.state === 'held').length,
    missingLamps: lamps.filter((item) => item.state === 'no-signal').length,
    sinceLabel: 'no prior visit',
    voice,
    letterDate: monthDay(fixture.letter.session_date) ?? fixture.letter.session_date,
    letterExcerpt: fixture.letter.body.split('. ')[0] ?? fixture.letter.body,
    letterBody: fixture.letter.body,
    strands,
    summary: summary(strands),
    spyNote: spyNote(fixture),
    totals,
    lightX,
  };
}

export function buildLot(fixture: DeskFixture, symbol: string): LotSheet | null {
  const home = buildHome(fixture);
  const strand = home.strands.find((item) => item.symbol === symbol);
  if (!strand) return null;
  const position = fixture.positions.find((row) => row.symbol === symbol && row.status === 'open');
  const fill = fixture.fills.find((row) => row.symbol === symbol);
  const stage = strand.stage ?? 'no signal';
  return {
    symbol,
    markLabel: strand.mark === null ? 'no signal' : formatUsd(strand.mark),
    closeLabel: strand.close === null ? 'no signal' : formatUsd(strand.close),
    lineLabel: strand.linePrice === null ? 'no signal' : formatUsd(strand.linePrice),
    pnlLabel: strand.pnl === null ? 'no signal' : signedUsd(strand.pnl),
    stageLabel: stage === 'at_cost' ? 'at cost' : stage === 'half_sold' ? 'half sold' : stage,
    thesis: fixture.thesis.summary,
    falsifier: fixture.thesis.falsifier,
    lineNote: position?.invalidation_note ?? 'no signal',
    fillLabel: fill
      ? `${fill.side} ${fill.quantity} @ ${formatUsd(fill.price)}`
      : 'no signal',
    truthRows: [
      strand.distance.source,
      strand.rowId ?? 'no signal',
      strand.distancePct === null ? 'no signal' : String(strand.distancePct),
      fixture.lot_marks.as_of ?? 'no signal',
      'writer no signal',
    ],
    spark: strand.closes,
    linePrice: strand.linePrice,
  };
}

export function buildTide(fixture: DeskFixture, id: TideFrame['id']): TideFrame | null {
  const home = buildHome(fixture);
  if (id === 'today') {
    return {
      id,
      title: 'Today',
      navLabel: home.navLabel,
      caption: `${weekday(SESSION_DATE) ?? ''} ${monthDay(SESSION_DATE) ?? SESSION_DATE}`.trim(),
      strands: home.strands,
      card: home.totals,
      excerpt: home.letterExcerpt,
      historical: false,
    };
  }
  const sessionDate = id === 'start' ? '2026-08-24' : '2026-09-08';
  const day = fixture.book_daily.rows.find((row) => row.session_date === sessionDate);
  if (!day) return null;
  const when = `${weekday(sessionDate) ?? ''} ${monthDay(sessionDate) ?? sessionDate}`.trim();
  const caption =
    id === 'start'
      ? `${when} · first stored session. Snapshot ${fixture.book.vs_start_note}`
      : `${when} · high-water ${formatUsd(day.hwm)}. Names here were open that session.`;
  return {
    id,
    title: id === 'start' ? 'Day one' : 'High water',
    navLabel: formatUsd(day.nav),
    caption,
    strands: dayStrands(day),
    card: id === 'hwm' ? [`Peak ${formatUsd(day.hwm)}`, 'Drawdown 0% that session'] : [`${formatUsd(day.nav)} cash`],
    excerpt: '',
    historical: true,
  };
}

export function homeSymbols(model: HomeModel): string[] {
  return model.strands.map((strand) => strand.symbol);
}

export function temperatureOf(model: HomeModel, symbol: string): string | null {
  const strand = model.strands.find((item) => item.symbol === symbol);
  if (!strand) return null;
  return tipTemp(strand.distancePct);
}
