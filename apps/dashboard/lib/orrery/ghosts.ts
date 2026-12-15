/**
 * Passes QUANTANAMO (and the other desks) did not take.
 * A missing candidate feed is not an empty month.
 */
import { fieldAngle } from '../field-bodies';

import { IPHONE_BUDGET } from './budget';
import { orbitPoint, systemOrigin, addVec } from './layout';
import { stopPlacement } from './placement';
import { missingSignal, numberSignal, storedSignal, type Signal } from './signal';
import type {
  DecisionCandidateRow,
  DecisionMarkRow,
  GhostReport,
  OrrerySteward,
  PassGhost,
  PassVerdict,
} from './types';

function verdictOf(pnl: number | null): PassVerdict {
  if (pnl === null || !Number.isFinite(pnl) || pnl === 0) return 'unscored';
  return pnl > 0 ? 'miss' : 'save';
}

function sameUtcMonth(iso: string, nowMs: number): boolean {
  const stamp = Date.parse(iso);
  if (!Number.isFinite(stamp) || !Number.isFinite(nowMs)) return false;
  const when = new Date(stamp);
  const now = new Date(nowMs);
  return when.getUTCFullYear() === now.getUTCFullYear() && when.getUTCMonth() === now.getUTCMonth();
}

function laterMark(
  marks: readonly DecisionMarkRow[] | null,
  decisionId: string,
  sessions: 1 | 5 | 20,
): Signal<number> {
  if (marks === null) return missingSignal('decision_marks');
  const row = marks.find((mark) => mark.decisionId === decisionId && mark.horizonSessions === sessions);
  if (!row) return missingSignal('decision_marks');
  return numberSignal(row.price, 'decision_marks.price', row.observedAt);
}

function nowPrice(marks: readonly DecisionMarkRow[] | null, decisionId: string): number | null {
  if (marks === null) return null;
  const preferred = [20, 5, 1] as const;
  for (const sessions of preferred) {
    const row = marks.find((mark) => (
      mark.decisionId === decisionId
      && mark.horizonSessions === sessions
      && mark.price !== null
      && Number.isFinite(mark.price)
    ));
    if (row?.price !== undefined && row.price !== null) return row.price;
  }
  return null;
}

function reasonSignal(row: DecisionCandidateRow): Signal<string> {
  const text = row.passReason?.trim() || row.reason?.trim() || '';
  if (!text) return missingSignal('decision_candidates.pass_reason');
  const source = row.passReason?.trim() ? 'decision_candidates.pass_reason' : 'decision_candidates.reason';
  return storedSignal(text, source, row.decidedAt);
}

export function readGhosts(
  candidates: readonly DecisionCandidateRow[] | null,
  marks: readonly DecisionMarkRow[] | null,
  nowMs: number,
): GhostReport {
  if (candidates === null) {
    return {
      feed: 'missing',
      ghosts: [],
      clipped: 0,
      month: { saves: null, misses: null, unscored: null, netCounterfactual: null },
    };
  }
  const skips = candidates.filter((row) => row.decision === 'skip');
  const built = skips.map((row) => ghostOf(row, marks));
  built.sort((a, b) => a.id.localeCompare(b.id));
  const ghosts = built.slice(0, IPHONE_BUDGET.maxGhosts);
  const monthRows = skips.filter((row) => sameUtcMonth(row.decidedAt, nowMs));
  let saves = 0;
  let misses = 0;
  let unscored = 0;
  let net = 0;
  let netReady = true;
  for (const row of monthRows) {
    const verdict = verdictOf(row.counterfactualPnl);
    if (verdict === 'save') saves += 1;
    else if (verdict === 'miss') misses += 1;
    else unscored += 1;
    if (row.counterfactualPnl === null || !Number.isFinite(row.counterfactualPnl)) netReady = false;
    else net += row.counterfactualPnl;
  }
  return {
    feed: 'stored',
    ghosts,
    clipped: built.length - ghosts.length,
    month: {
      saves,
      misses,
      unscored,
      netCounterfactual: netReady ? net : null,
    },
  };
}

function ghostOf(row: DecisionCandidateRow, marks: readonly DecisionMarkRow[] | null): PassGhost {
  const symbol = row.instrument?.trim() || row.id;
  const steward: OrrerySteward = row.steward;
  const angle = fieldAngle(row.id);
  const price = nowPrice(marks, row.id);
  const line = row.linePrice;
  const placed = price !== null && line !== null && line > 0 ? stopPlacement(price, line) : null;
  const usable = placed !== null && placed.kind !== 'unmarked';
  const radius = usable && placed ? placed.radius : stopPlacement(null, null).radius;
  return {
    id: row.id,
    symbol,
    steward,
    angle,
    world: addVec(systemOrigin(steward), orbitPoint(angle, radius)),
    placement: usable && placed
      ? storedSignal(placed.radius, 'decision_marks', null)
      : missingSignal(marks === null ? 'decision_marks' : 'decision_candidates.line_price'),
    kind: placed?.kind ?? null,
    verdict: verdictOf(row.counterfactualPnl),
    reason: reasonSignal(row),
    later: {
      plus1: laterMark(marks, row.id, 1),
      plus5: laterMark(marks, row.id, 5),
      plus20: laterMark(marks, row.id, 20),
    },
  };
}
