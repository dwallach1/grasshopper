import { formatPtClock, instantMs, sessionCloseMs } from './clock';
import { moneyText } from './format';
import type { DeskBundle } from './parse';
import { traced } from './trace';
import type { SinceEvent, SinceSummary } from './types';
import { isForbiddenTradeSymbol } from './voice-guard';

const LINE_CAP = 60;

function after(at: string, lastSeenMs: number): boolean {
  const ms = instantMs(at);
  return ms !== null && ms > lastSeenMs;
}

function clip(parts: readonly string[]): string {
  const kept = [...parts];
  let line = kept.join(' · ');
  while (line.length > LINE_CAP && kept.length > 1) {
    kept.pop();
    line = kept.join(' · ');
  }
  if (line.length <= LINE_CAP) return line;
  return `${line.slice(0, LINE_CAP - 1)}…`;
}

function collect(bundle: DeskBundle, lastSeenMs: number): SinceEvent[] {
  const events: SinceEvent[] = [];

  for (const fill of bundle.fills) {
    if (!after(fill.at, lastSeenMs)) continue;
    if (isForbiddenTradeSymbol(fill.symbol)) continue;
    const verb = fill.side === 'buy' ? 'Bought' : fill.side === 'sell' ? 'Sold' : 'Fill';
    const text = `${verb} ${fill.symbol}`;
    events.push({
      kind: 'fill',
      at: fill.at,
      symbol: fill.symbol,
      text,
      traced: traced(text, 'fill_log', fill.id, 'side', fill.at, null),
    });
  }

  const priorLine = new Map<string, number | null>();
  const log = [...bundle.riskLog].sort((left, right) => {
    if (left.lotId !== right.lotId) return left.lotId < right.lotId ? -1 : 1;
    return left.sessionDate < right.sessionDate ? -1 : left.sessionDate > right.sessionDate ? 1 : 0;
  });
  for (const row of log) {
    const previous = priorLine.get(row.lotId);
    priorLine.set(row.lotId, row.linePrice);
    if (previous === undefined || previous === null || row.linePrice === null) continue;
    if (Math.abs(previous - row.linePrice) < 0.0001) continue;
    if (isForbiddenTradeSymbol(row.symbol)) continue;
    const closeMs = sessionCloseMs(row.sessionDate);
    if (closeMs === null || closeMs <= lastSeenMs) continue;
    const at = new Date(closeMs).toISOString();
    const price = moneyText(row.linePrice) ?? 'no signal';
    events.push({
      kind: 'line',
      at,
      symbol: row.symbol,
      text: price,
      traced: traced(price, row.table, `${row.lotId}:${row.sessionDate}`, 'line_price', at, null),
    });
  }

  for (const row of bundle.narration) {
    if (row.kind === 'fill' || row.kind === '') continue;
    if (!after(row.at, lastSeenMs)) continue;
    if (isForbiddenTradeSymbol(row.symbol)) continue;
    events.push({
      kind: 'thought',
      at: row.at,
      symbol: row.symbol,
      text: row.text,
      traced: traced(row.text, row.table, row.id, 'text', row.at, null),
    });
  }

  for (const row of bundle.timeline) {
    if (row.kind !== 'lesson') continue;
    if (!after(row.at, lastSeenMs)) continue;
    if (isForbiddenTradeSymbol(row.symbol)) continue;
    events.push({
      kind: 'thought',
      at: row.at,
      symbol: row.symbol,
      text: row.detail,
      traced: traced(row.detail, row.refTable, row.refId, 'detail', row.at, null),
    });
  }

  if (bundle.letter?.publishedAt && after(bundle.letter.publishedAt, lastSeenMs)) {
    events.push({
      kind: 'letter',
      at: bundle.letter.publishedAt,
      symbol: null,
      text: bundle.letter.body,
      traced: traced(bundle.letter.body, bundle.letter.table, bundle.letter.sessionDate, 'body', bundle.letter.publishedAt, null),
    });
  }

  for (const routine of bundle.routines) {
    if (routine.lastRunAt === null || !after(routine.lastRunAt, lastSeenMs)) continue;
    events.push({
      kind: 'routine',
      at: routine.lastRunAt,
      symbol: null,
      text: routine.name,
      traced: traced(routine.name, 'routines', routine.id, 'last_run_at', routine.lastRunAt, null),
    });
  }

  events.sort((left, right) => {
    const leftMs = instantMs(left.at) ?? 0;
    const rightMs = instantMs(right.at) ?? 0;
    return rightMs - leftMs;
  });
  return dedupe(events);
}

function dedupe(events: readonly SinceEvent[]): SinceEvent[] {
  const seen = new Set<string>();
  const out: SinceEvent[] = [];
  for (const event of events) {
    const key = `${event.kind}|${event.at}|${event.text.slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(event);
  }
  return out;
}

function summarize(when: string, events: readonly SinceEvent[]): string {
  const buys = events.filter((event) => event.kind === 'fill' && event.text.startsWith('Bought'));
  const sells = events.filter((event) => event.kind === 'fill' && event.text.startsWith('Sold'));
  const lines = events.filter((event) => event.kind === 'line' && event.symbol !== null);
  const thoughts = events.filter((event) => event.kind === 'thought');
  const parts = [`Since ${when}`];
  const newestBuy = buys[0];
  const newestSell = sells[0];
  const newestLine = lines[0];
  if (newestBuy?.symbol) parts.push(`bought ${newestBuy.symbol}`);
  else if (newestSell?.symbol) parts.push(`sold ${newestSell.symbol}`);
  else parts.push('no orders');
  if (newestLine?.symbol) parts.push(`${newestLine.symbol} line → ${newestLine.text}`);
  else if (thoughts.length === 1) parts.push('1 thought');
  else if (thoughts.length > 1) parts.push(`${thoughts.length} thoughts`);
  return clip(parts);
}

export function buildSince(bundle: DeskBundle, lastSeenAt: string | null): SinceSummary {
  const seenMs = instantMs(lastSeenAt);
  const when = formatPtClock(lastSeenAt);
  if (lastSeenAt === null || seenMs === null || when === null) {
    return { lastSeenAt: null, line: 'No prior look stored.', events: [], nothingNew: true };
  }
  const events = collect(bundle, seenMs);
  if (events.length === 0) {
    return {
      lastSeenAt,
      line: clip([`Nothing new since ${when}.`]),
      events: [],
      nothingNew: true,
    };
  }
  return {
    lastSeenAt,
    line: summarize(when, events),
    events,
    nothingNew: false,
  };
}
