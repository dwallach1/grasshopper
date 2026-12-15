import type {
  BookPrint,
  ChronoscopeEvent,
  Milestone,
  OutcomePrint,
  StoredRef,
} from './types';

export type MilestoneInput = {
  events: ChronoscopeEvent[];
  prints: BookPrint[];
  outcomes: OutcomePrint[];
};

function eventIdForRow(events: ChronoscopeEvent[], rowId: string): string | null {
  const found = events.find((event) => event.ref?.row_id === rowId);
  return found ? found.id : null;
}

function firstTrade(events: ChronoscopeEvent[]): Milestone | null {
  const fills = events.filter((event) => event.kind === 'fill');
  const entries = events.filter((event) => event.kind === 'entry');
  const pool = fills.length > 0 ? fills : entries;
  const first = pool.slice().sort((a, b) => a.at_ms - b.at_ms || a.id.localeCompare(b.id))[0];
  if (!first || !first.ref) return null;
  return {
    kind: 'first_trade',
    at: first.at,
    session_date: first.session_date,
    event_id: first.id,
    rows: [first.ref],
    nav: null,
    drawdown_pct: null,
    peak: null,
    trough: null,
    realized_pnl: null,
  };
}

function highWater(events: ChronoscopeEvent[], prints: BookPrint[]): Milestone | null {
  let best: BookPrint | null = null;
  for (const print of prints) {
    if (!best || print.nav.value > best.nav.value || (print.nav.value === best.nav.value && print.at_ms < best.at_ms)) {
      best = print;
    }
  }
  if (!best) return null;
  return {
    kind: 'high_water',
    at: best.at,
    session_date: best.session_date,
    event_id: eventIdForRow(events, best.nav.ref.row_id) ?? best.event_id,
    rows: [best.nav.ref],
    nav: best.nav,
    drawdown_pct: null,
    peak: best.nav,
    trough: null,
    realized_pnl: null,
  };
}

function drawdownPct(trough: number, peak: number): number | null {
  if (!(peak > 0)) return null;
  return ((trough - peak) / peak) * 100;
}

function maxDrawdown(events: ChronoscopeEvent[], prints: BookPrint[]): Milestone | null {
  const ordered = prints.slice().sort((a, b) => a.at_ms - b.at_ms || a.event_id.localeCompare(b.event_id));
  let peak: BookPrint | null = null;
  let worstTrough: BookPrint | null = null;
  let worstPeak: BookPrint | null = null;
  let worst = 0;
  let seen = false;
  for (const print of ordered) {
    if (!peak || print.nav.value > peak.nav.value) peak = print;
    const pct = drawdownPct(print.nav.value, peak.nav.value);
    if (pct === null) continue;
    if (!seen || pct < worst) {
      seen = true;
      worst = pct;
      worstTrough = print;
      worstPeak = peak;
    }
  }
  if (!worstTrough || !worstPeak) return null;
  const rows: StoredRef[] = [worstPeak.nav.ref, worstTrough.nav.ref];
  return {
    kind: 'max_drawdown',
    at: worstTrough.at,
    session_date: worstTrough.session_date,
    event_id: eventIdForRow(events, worstTrough.nav.ref.row_id) ?? worstTrough.event_id,
    rows,
    nav: worstTrough.nav,
    drawdown_pct: drawdownPct(worstTrough.nav.value, worstPeak.nav.value),
    peak: worstPeak.nav,
    trough: worstTrough.nav,
    realized_pnl: null,
  };
}

function tradeMilestone(
  events: ChronoscopeEvent[],
  outcomes: OutcomePrint[],
  kind: 'best_trade' | 'worst_trade',
): Milestone | null {
  let chosen: OutcomePrint | null = null;
  for (const outcome of outcomes) {
    if (!chosen) {
      chosen = outcome;
      continue;
    }
    const better = kind === 'best_trade'
      ? outcome.realized_pnl.value > chosen.realized_pnl.value
      : outcome.realized_pnl.value < chosen.realized_pnl.value;
    const tie = outcome.realized_pnl.value === chosen.realized_pnl.value && outcome.at_ms < chosen.at_ms;
    if (better || tie) chosen = outcome;
  }
  if (!chosen) return null;
  return {
    kind,
    at: chosen.at,
    session_date: chosen.session_date,
    event_id: eventIdForRow(events, chosen.row_id) ?? `outcome:trade_outcomes:${chosen.row_id}`,
    rows: [chosen.realized_pnl.ref],
    nav: null,
    drawdown_pct: null,
    peak: null,
    trough: null,
    realized_pnl: chosen.realized_pnl,
  };
}

/** Milestones are the extreme stored rows. Dates come from those rows, never from a calendar literal. */
export function detectMilestones(input: MilestoneInput): Milestone[] {
  const found: Milestone[] = [];
  const first = firstTrade(input.events);
  const water = highWater(input.events, input.prints);
  const drawdown = maxDrawdown(input.events, input.prints);
  const best = tradeMilestone(input.events, input.outcomes, 'best_trade');
  const worst = tradeMilestone(input.events, input.outcomes, 'worst_trade');
  if (first) found.push(first);
  if (water) found.push(water);
  if (drawdown) found.push(drawdown);
  if (best) found.push(best);
  if (worst) found.push(worst);
  return found;
}
