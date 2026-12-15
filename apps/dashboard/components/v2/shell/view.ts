import type { HomeModel, MarketStatus, RuleLamp, Traced } from '../../../lib/desk-v2/types';
import { pacificClock, pacificDate, signedMoney, signedPercent, unsignedMoney } from '../figure/format';

/**
 * Presentation for the v2 home. Every string here is formatted from a stored
 * value in HomeModel (lib/desk-v2). Nothing is computed that the ledger did
 * not store; a null stays null and the component draws the hatch.
 */

export type FigureTone = 'primary' | 'ember' | 'lumen' | 'neutral';

export type FigureView = {
  readonly id: string;
  readonly text: string | null;
  readonly tone: FigureTone;
  readonly trace: Traced<number>;
};

export type SpyView = {
  readonly text: string;
  readonly trace: Traced<number>;
};

export type LampSummary = {
  readonly held: number;
  readonly total: number;
  readonly silent: number;
  readonly broken: number;
  readonly label: string;
};

export type HomeView = {
  readonly steward: string;
  readonly last4: string | null;
  readonly status: string;
  readonly lightAge: string | null;
  readonly nav: FigureView;
  readonly day: FigureView;
  readonly sinceStart: FigureView;
  readonly fromPeak: FigureView;
  readonly spy: SpyView | null;
  /** First stored book_daily session, e.g. "Mon Aug 24". */
  readonly firstSessionLabel: string | null;
  readonly startHref: string;
  readonly peakHref: string;
  readonly peakLabel: string | null;
  readonly lamps: LampSummary;
  readonly letterLabel: string | null;
  /** x of the lot nearest its line, percent of the width (the glass catches this light). */
  readonly nearestX: number;
};

const STATUS = {
  open: 'open',
  closed: 'closed',
  pre_open: 'pre-open',
  holiday: 'holiday',
  weekend: 'weekend',
} satisfies Record<MarketStatus, string>;

function toneOf(value: number | null): FigureTone {
  if (value === null) return 'neutral';
  return value < 0 ? 'ember' : value > 0 ? 'lumen' : 'primary';
}

function money(value: number | null, signed: boolean): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return signed ? signedMoney(value) : unsignedMoney(value);
}

function percent(points: number | null): string | null {
  if (points === null || !Number.isFinite(points)) return null;
  return signedPercent(points);
}

function scaleTrace(trace: Traced<number>, factor: number): Traced<number> {
  return trace.value === null ? trace : { ...trace, value: trace.value * factor };
}

export function lampSummary(lamps: readonly RuleLamp[]): LampSummary {
  const held = lamps.filter((lamp) => lamp.state === 'held').length;
  const silent = lamps.filter((lamp) => lamp.state === 'no_signal').length;
  const broken = lamps.filter((lamp) => lamp.state === 'broken').length;
  const total = lamps.length;
  const label = broken > 0 ? `${broken} rule${broken === 1 ? '' : 's'} broken` : `rules held ${held}/${total}`;
  return { held, total, silent, broken, label };
}

export function nearestX(count: number): number {
  return count === 0 ? 50 : (0.5 / count) * 100;
}

export function tideHref(session: string | null): string {
  return session === null ? '/tide?ui=v2' : `/tide?at=${session}&ui=v2`;
}

export function homeView(home: HomeModel, options: { steward: string; firstSession: string | null }): HomeView {
  const day = home.dayPnl;
  const vsStartPct = scaleTrace(home.dayOne.vsStartPct, 100);
  const spy = home.dayOne.spy;
  const spyText = spy.spyReturn.value === null ? null : percent(spy.spyReturn.value * 100);
  const sessionLetter = home.letter.value === null ? null : home.letter.row_id;
  return {
    steward: options.steward,
    last4: home.last4,
    status: STATUS[home.market.status],
    lightAge: home.market.lightAge,
    nav: { id: 'nav', text: money(home.nav.value, false), tone: 'primary', trace: home.nav },
    day: { id: 'day', text: money(day.value, true), tone: toneOf(day.value), trace: day },
    sinceStart: { id: 'since-start', text: percent(vsStartPct.value), tone: toneOf(vsStartPct.value), trace: vsStartPct },
    fromPeak: { id: 'from-peak', text: percent(home.fromPeakPct.value), tone: toneOf(home.fromPeakPct.value), trace: home.fromPeakPct },
    spy: spyText === null ? null : { text: `SPY ${spyText} ${spy.label.replace(/^SPY /, '')}`, trace: spy.spyReturn },
    firstSessionLabel: sessionLabel(options.firstSession),
    startHref: tideHref(options.firstSession),
    peakHref: tideHref(home.dayOne.peakSession),
    peakLabel: sessionLabel(home.dayOne.peakSession),
    lamps: lampSummary(home.constitution),
    letterLabel: sessionLabel(sessionLetter),
    nearestX: nearestX(home.waterline.length),
  };
}

/** "Mon Aug 24" from a stored session date (read as a calendar day, never shifted). Null when it does not parse. */
export function sessionLabel(sessionDate: string | null): string | null {
  if (sessionDate === null || !/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return null;
  return pacificDate(sessionDate);
}

/** "4:23 PM" in PT. Null when the instant is not stored. */
export function clockLabel(iso: string | null): string | null {
  if (iso === null || !Number.isFinite(Date.parse(iso))) return null;
  return pacificClock(iso);
}
