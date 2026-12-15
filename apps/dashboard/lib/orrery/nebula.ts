/**
 * Mind nebula from cycles, tests, lessons, and paper signals already on the desk.
 * Paper P/L color waits on paper_rule_daily. A missing return is not zero.
 */
import { fieldAngle } from '../field-bodies';
import type { DeskPayload } from '../ledger-types';

import type { Vec3 } from './layout';
import { missingSignal, numberSignal, storedSignal, type Signal } from './signal';
import type { NebulaBody, NebulaFilament, NebulaKind, PaperRuleDaily } from './types';

function pointFor(id: string, kind: NebulaKind): Vec3 {
  const angle = fieldAngle(id);
  const lift = fieldAngle(`${id}:nebula`);
  const ring = kind === 'hypothesis'
    ? 1.15
    : kind === 'running'
      ? 2.05
      : kind === 'survivor'
        ? 3.15
        : kind === 'paper'
          ? 2.55
          : 4.25;
  return {
    x: Math.sin(angle) * ring,
    y: (lift / (Math.PI * 2) - 0.5) * 1.1,
    z: Math.cos(angle) * ring,
  };
}

function kindOf(status: string): NebulaKind | null {
  if (status === 'queued') return 'running';
  if (status === 'survived') return 'survivor';
  if (status === 'killed') return 'killed';
  if (status === 'retired') return 'retired';
  return null;
}

function latestPaper(rows: readonly PaperRuleDaily[] | null, ruleId: string): PaperRuleDaily | null {
  if (rows === null) return null;
  let best: PaperRuleDaily | null = null;
  for (const row of rows) {
    if (row.ruleId !== ruleId) continue;
    if (!best || row.sessionDate > best.sessionDate) best = row;
  }
  return best;
}

export type NebulaField = {
  readonly bodies: NebulaBody[];
  readonly filaments: NebulaFilament[];
};

export function readNebula(
  desk: DeskPayload,
  paperDaily: readonly PaperRuleDaily[] | null,
): NebulaField {
  const bodies: NebulaBody[] = [];
  for (const cycle of desk.cycles ?? []) {
    const id = `cycle:${cycle.id}`;
    bodies.push({
      id,
      kind: 'hypothesis',
      label: cycle.hypothesis.trim() || `cycle ${cycle.id}`,
      point: pointFor(id, 'hypothesis'),
      luminosity: missingSignal('strategy_tests.deflated_sharpe'),
      death: null,
      paperReturn: missingSignal('paper_rule_daily'),
      rings: missingSignal('paper_signals'),
    });
  }
  for (const test of desk.tests ?? []) {
    const kind = kindOf(test.status);
    if (kind === null) continue;
    const id = `test:${test.id}`;
    const sharpe = kind === 'survivor' ? test.deflated_sharpe : null;
    bodies.push({
      id,
      kind,
      label: test.variant_label.trim() || `test ${test.id}`,
      point: pointFor(id, kind),
      luminosity: kind === 'survivor'
        ? numberSignal(sharpe, 'strategy_tests.deflated_sharpe', test.tested_at)
        : missingSignal('strategy_tests.deflated_sharpe'),
      death: kind === 'killed' ? (test.failure_reason?.trim() || test.autopsy?.trim() || null) : null,
      paperReturn: missingSignal('paper_rule_daily'),
      rings: missingSignal('paper_signals'),
    });
  }
  const counts = new Map<string, number>();
  for (const signal of desk.paper_signals ?? []) {
    counts.set(signal.rule_id, (counts.get(signal.rule_id) ?? 0) + 1);
  }
  for (const [ruleId, count] of counts) {
    const id = `paper:${ruleId}`;
    const daily = latestPaper(paperDaily, ruleId);
    const paperReturn: Signal<number> = paperDaily === null
      ? missingSignal('paper_rule_daily')
      : numberSignal(daily?.cumulativeReturn ?? null, 'paper_rule_daily.cumulative_return', daily?.sessionDate ?? null);
    bodies.push({
      id,
      kind: 'paper',
      label: ruleId,
      point: pointFor(id, 'paper'),
      luminosity: missingSignal('strategy_tests.deflated_sharpe'),
      death: null,
      paperReturn,
      rings: storedSignal(count, 'paper_signals', null),
    });
  }
  const byId = new Map(bodies.map((body) => [body.id, body]));
  const filaments: NebulaFilament[] = [];
  for (const lesson of desk.lessons ?? []) {
    const from = byId.get(`cycle:${lesson.cycle_id}`);
    const to = lesson.test_id === null ? undefined : byId.get(`test:${lesson.test_id}`);
    if (!from || !to) continue;
    filaments.push({
      id: `lesson:${lesson.id}`,
      from: from.point,
      to: to.point,
    });
  }
  return { bodies, filaments };
}
