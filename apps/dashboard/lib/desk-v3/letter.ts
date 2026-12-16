/** The Daily Letter, synthesized client-side from that session's raw rows. */
import type { Desk, FillRow, ClosedTrade } from './derive';
import { nyDate, num, ts } from './derive';
import type { RawLesson, RawLetter, RawNarration } from './types';
import { money, pct, price, qty, signedMoney } from './format';

export interface LetterFigure { label: string; value: string; tone?: 'up' | 'down' | 'flat' | 'none' }
export interface Letter {
  date: string;
  hasData: boolean;
  headline: string;
  dek: string;
  figures: LetterFigure[];
  paragraphs: string[];
  fills: FillRow[];
  exits: ClosedTrade[];
  lessons: RawLesson[];
  notes: RawNarration[];
  stored: RawLetter | null;
  prev: string | null;
  next: string | null;
}

export function buildLetter(desk: Desk, date: string): Letter {
  const t = desk.raw.tables;
  const snaps = t.account_snapshots
    .filter((s) => nyDate(s.observed_at) === date && (num(s.total_value) ?? 0) > 0)
    .sort((a, b) => (ts(a.observed_at) ?? 0) - (ts(b.observed_at) ?? 0));
  const close = snaps.length ? num(snaps[snaps.length - 1]!.total_value) : null;
  const cash = snaps.length ? num(snaps[snaps.length - 1]!.cash) : null;
  const prevPoint = desk.curve.filter((p) => p.date < date).at(-1) ?? null;
  const prevClose = prevPoint?.nav ?? null;
  const change = close !== null && prevClose !== null ? close - prevClose : null;
  const changePct = change !== null && prevClose ? change / prevClose : null;
  const point = desk.curve.find((p) => p.date === date) ?? null;
  const prevBench = prevPoint?.bench ?? null;
  const benchPct = point?.benchExact && point.bench != null && prevBench ? point.bench / prevBench - 1 : null;
  const fills = desk.fills.filter((f) => f.date === date).sort((a, b) => (ts(a.at) ?? 0) - (ts(b.at) ?? 0));
  const exits = desk.closed.filter((c) => c.closedDate === date);
  const lessons = desk.lessons.filter((l) => nyDate(l.created_at) === date);
  const notes = desk.narration.filter((n) => nyDate(n.ts) === date).sort((a, b) => (ts(a.ts) ?? 0) - (ts(b.ts) ?? 0));
  const stored = t.daily_letter.find((l) => l.session_date.slice(0, 10) === date) ?? null;
  const buys = fills.filter((f) => f.side === 'buy');
  const realized = exits.length && exits.every((e) => e.pnl !== null) ? exits.reduce((s, e) => s + (e.pnl ?? 0), 0) : null;

  const headline = close === null
    ? (fills.length ? fills.length + ' fills, no closing mark stored' : 'No stored session')
    : 'NAV ' + money(close) + (change === null ? '' : ', ' + signedMoney(change) + ' on the day');
  const dekParts: string[] = [];
  if (exits.length) dekParts.push(exits.length + (exits.length === 1 ? ' exit' : ' exits') + ' for ' + signedMoney(realized));
  if (buys.length) dekParts.push('bought ' + [...new Set(buys.map((b) => b.symbol))].join(', '));
  if (lessons.length) dekParts.push(lessons.length + (lessons.length === 1 ? ' lesson' : ' lessons') + ' logged');
  const dek = dekParts.length ? cap(dekParts.join(' · ')) : 'A quiet session: no fills, no exits, no new lessons.';

  const paragraphs: string[] = [];
  if (close !== null) {
    let p = 'The book closed at ' + money(close);
    if (change !== null) p += ', ' + signedMoney(change) + ' (' + pct(changePct, 2, true) + ') from the prior close of ' + money(prevClose);
    if (benchPct !== null) p += ', against SPY ' + pct(benchPct, 2, true);
    p += '.';
    if (cash !== null) p += ' Cash ended at ' + money(cash) + '.';
    paragraphs.push(p);
  }
  if (exits.length) {
    paragraphs.push('Exits: ' + exits.map((e) => e.symbol + ' ' + signedMoney(e.pnl) + (e.ret !== null ? ' (' + pct(e.ret, 1, true) + ')' : '')).join(', ') + '. Realized ' + signedMoney(realized) + '.');
  }
  if (buys.length) {
    paragraphs.push('Entries: ' + buys.map((b) => b.symbol + ' ' + qty(b.qty) + ' sh @ ' + price(b.price)).join(', ') + '.');
  }
  if (lessons.length) {
    paragraphs.push('What the desk learned: ' + lessons.slice(0, 3).map((l) => l.summary.replace(/\s+/g, ' ').trim()).join(' — ') + (lessons.length > 3 ? ' (+' + (lessons.length - 3) + ' more)' : ''));
  }
  const figures: LetterFigure[] = [
    { label: 'Close', value: money(close) },
    { label: 'Day', value: signedMoney(change), tone: change === null ? 'none' : change > 0 ? 'up' : change < 0 ? 'down' : 'flat' },
    { label: 'SPY', value: pct(benchPct, 2, true), tone: benchPct === null ? 'none' : benchPct > 0 ? 'up' : 'down' },
    { label: 'Realized', value: signedMoney(realized), tone: realized === null ? 'none' : realized > 0 ? 'up' : 'down' },
    { label: 'Fills', value: String(fills.length) },
  ];
  const dates = desk.letterDates;
  const i = dates.indexOf(date);
  return {
    date, hasData: close !== null || fills.length > 0 || notes.length > 0 || stored !== null,
    headline, dek, figures, paragraphs, fills, exits, lessons, notes, stored,
    prev: i >= 0 && i + 1 < dates.length ? dates[i + 1]! : null,
    next: i > 0 ? dates[i - 1]! : null,
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
