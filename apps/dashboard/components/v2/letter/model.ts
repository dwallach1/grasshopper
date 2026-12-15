import { missing, traced } from '../../../lib/desk-v2/trace';
import type { DeskBundle } from '../../../lib/desk-v2';
import type { HomeModel, Traced } from '../../../lib/desk-v2/types';
import { isForbiddenTradeSymbol } from '../../../lib/desk-v2/voice-guard';
import { pacificDate, plainPercent, signedMoney, signedPercent, unsignedMoney } from '../figure/format';
import type { FigureTone } from '../shell/view';
import type { LotSnapshot } from '../lot/snapshot';
import { toneOf, type Tone } from '../lot/thread-layout';

/**
 * The evening letter for one session, from the stored daily_letter row. The body
 * is the stored text, untouched. Money and percent tokens in it become provable
 * spans when they equal a stored number of that row (or the book's stored day
 * P/L for the same session); a token that matches nothing stays as written and
 * says so on long-press. The share card draws from the same figure list.
 */

export type LetterFigureKey = 'nav' | 'day' | 'from_peak' | 'deployed' | 'open_risk' | 'cash' | 'peak';

export type LetterFigure = {
  readonly key: LetterFigureKey;
  readonly label: string;
  readonly text: string | null;
  readonly tone: FigureTone;
  readonly trace: Traced<number>;
};

export type LetterSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'figure'; readonly text: string; readonly key: LetterFigureKey }
  | { readonly kind: 'written'; readonly text: string };

export type LetterStrand = { readonly symbol: string; readonly distance: number | null; readonly tone: Tone };

export type LetterModel = {
  readonly date: string;
  readonly dateLabel: string;
  readonly steward: string;
  readonly body: Traced<string>;
  readonly publishedAt: string | null;
  readonly segments: readonly LetterSegment[];
  readonly figures: readonly LetterFigure[];
  readonly strands: readonly LetterStrand[];
};

/** The figures the share card prints, in order. The page prints all of them too. */
export const SHARE_KEYS = ['nav', 'day', 'from_peak', 'deployed', 'open_risk', 'cash'] as const satisfies readonly LetterFigureKey[];

const TOKEN = /\$\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?%/g;

function toneFor(value: number | null): FigureTone {
  if (value === null) return 'neutral';
  return value < 0 ? 'ember' : value > 0 ? 'lumen' : 'primary';
}

function num(value: number | null, rowId: string, field: string, at: string | null): Traced<number> {
  return value === null ? missing<number>('daily_letter', field, 'not_stored') : traced(value, 'daily_letter', rowId, field, at, null);
}

export function letterDates(snap: LotSnapshot, steward = 'quantanamo'): string[] {
  return snap.letters.filter((row) => row.steward === steward && row.body !== null).map((row) => row.sessionDate).sort();
}

export function buildLetter(bundle: DeskBundle, snap: LotSnapshot, home: HomeModel, date: string, steward = 'quantanamo'): LetterModel | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const row = snap.letters.find((item) => item.steward === steward && item.sessionDate === date);
  if (row === undefined || row.body === null) return null;
  const rowId = row.sessionDate;
  const at = row.asOf;
  const sessions = bundle.bookDaily.filter((day) => day.steward === steward).map((day) => day.sessionDate).sort();
  const sameSession = sessions.at(-1) === date && home.dayPnl.value !== null;
  const day = sameSession ? home.dayPnl : missing<number>('book', 'day_pnl', 'not_stored_for_session');
  const drawdown = row.drawdownPct === null ? null : -row.drawdownPct;
  const figures: LetterFigure[] = [
    { key: 'nav', label: 'NAV', text: row.nav === null ? null : unsignedMoney(row.nav), tone: 'primary', trace: num(row.nav, rowId, 'numbers.nav', at) },
    { key: 'day', label: 'today', text: day.value === null ? null : signedMoney(day.value), tone: toneFor(day.value), trace: day },
    {
      key: 'from_peak',
      label: 'from peak',
      text: drawdown === null ? null : signedPercent(drawdown),
      tone: toneFor(drawdown),
      trace: drawdown === null ? missing<number>('daily_letter', 'numbers.drawdown_pct', 'not_stored') : traced(drawdown, 'daily_letter', rowId, 'numbers.drawdown_pct × −1', at, null),
    },
    { key: 'deployed', label: 'deployed', text: row.deployedPct === null ? null : plainPercent(row.deployedPct), tone: 'primary', trace: num(row.deployedPct, rowId, 'numbers.deployed_pct', at) },
    { key: 'open_risk', label: 'open risk', text: row.openRisk === null ? null : unsignedMoney(row.openRisk), tone: 'primary', trace: num(row.openRisk, rowId, 'numbers.open_risk', at) },
    { key: 'cash', label: 'cash', text: row.cash === null ? null : unsignedMoney(row.cash), tone: 'primary', trace: num(row.cash, rowId, 'numbers.cash', at) },
    { key: 'peak', label: 'peak', text: row.hwm === null ? null : unsignedMoney(row.hwm), tone: 'primary', trace: num(row.hwm, rowId, 'numbers.hwm', at) },
  ];
  return {
    date,
    dateLabel: pacificDate(date),
    steward,
    body: traced(row.body, 'daily_letter', rowId, 'body', row.publishedAt, null),
    publishedAt: row.publishedAt,
    segments: segmentsOf(row.body, figures),
    figures,
    strands: strandsOf(bundle, date),
  };
}

/** Bind each money or percent token in the stored body to a stored figure with the identical printed text. */
export function segmentsOf(body: string, figures: readonly LetterFigure[]): LetterSegment[] {
  const byText = new Map<string, LetterFigureKey>();
  for (const figure of figures) {
    if (figure.trace.value === null) continue;
    const value = figure.trace.value;
    const printed = figure.key === 'deployed' || figure.key === 'from_peak' ? plainPercent(value) : unsignedMoney(Math.abs(value));
    if (!byText.has(printed)) byText.set(printed, figure.key);
  }
  const out: LetterSegment[] = [];
  let cursor = 0;
  for (const match of body.matchAll(TOKEN)) {
    const start = match.index;
    const token = match[0];
    if (start > cursor) out.push({ kind: 'text', text: body.slice(cursor, start) });
    const key = byText.get(token);
    out.push(key === undefined ? { kind: 'written', text: token } : { kind: 'figure', text: token, key });
    cursor = start + token.length;
  }
  if (cursor < body.length) out.push({ kind: 'text', text: body.slice(cursor) });
  return out;
}

/** The lots held at that session's close, nearest to the line first (the card's small waterline). */
export function strandsOf(bundle: DeskBundle, date: string): LetterStrand[] {
  const seen = new Set<string>();
  const out: LetterStrand[] = [];
  for (const mark of bundle.lotMarks) {
    if (mark.sessionDate !== date || isForbiddenTradeSymbol(mark.symbol) || seen.has(mark.lotId)) continue;
    seen.add(mark.lotId);
    out.push({ symbol: mark.symbol, distance: mark.distancePct, tone: toneOf(mark.distancePct) });
  }
  return out.sort((a, b) => {
    if (a.distance === null && b.distance === null) return a.symbol.localeCompare(b.symbol);
    if (a.distance === null) return 1;
    if (b.distance === null) return -1;
    return a.distance - b.distance || a.symbol.localeCompare(b.symbol);
  });
}

export function shareFigures(model: LetterModel): LetterFigure[] {
  return SHARE_KEYS.map((key) => model.figures.find((figure) => figure.key === key)).filter((figure): figure is LetterFigure => figure !== undefined);
}
