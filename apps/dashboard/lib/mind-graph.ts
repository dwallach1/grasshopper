/**
 * The mind is a layout of ledger rows, not a score.
 * Rings are the kind of row. Lines exist only when both ends name each other.
 */
import type { CycleRow, LessonRow, PaperSignalRow, StrategyTestRow } from './ledger-types';
import { lessonDisposition } from './desk-curve';
import { fieldAngle } from './field-bodies';

export type MindKind = 'hypothesis' | 'test' | 'lesson';
export type MindTone = 'up' | 'down' | 'flat' | 'open';

export type MindNode = {
  id: string;
  kind: MindKind;
  label: string;
  detail: string;
  angle: number;
  radius: number;
  tone: MindTone;
};

export type MindLink = { from: string; to: string };

export type MindCurve = {
  rule: string;
  /** Percent versus the first stored paper price of this rule. */
  points: { at: number; value: number }[];
};

function stamp(value: string | null | undefined): string {
  return value ?? '';
}

const HYPOTHESIS_CAP = 24;
const TEST_CAP = 36;
const LESSON_CAP = 36;

function toneForTest(status: string): MindTone {
  if (status === 'survived') return 'up';
  if (status === 'killed') return 'down';
  if (status === 'retired') return 'flat';
  return 'open';
}

function toneForLesson(row: LessonRow): MindTone {
  const state = lessonDisposition(row);
  if (state === 'retired') return 'flat';
  if (state === 'kept' || state === 'playbook') return 'up';
  return 'open';
}

export function mindGraph(input: {
  cycles: readonly CycleRow[];
  tests: readonly StrategyTestRow[];
  lessons: readonly LessonRow[];
}): { nodes: MindNode[]; links: MindLink[]; hidden: number } {
  const cycles = [...input.cycles].sort((a, b) => a.id - b.id).slice(0, HYPOTHESIS_CAP);
  const tests = [...input.tests].sort((a, b) => stamp(b.tested_at).localeCompare(stamp(a.tested_at)) || b.id - a.id).slice(0, TEST_CAP);
  const lessons = [...input.lessons].sort((a, b) => stamp(b.created_at).localeCompare(stamp(a.created_at)) || b.id - a.id).slice(0, LESSON_CAP);
  const hidden = Math.max(0, input.cycles.length - cycles.length)
    + Math.max(0, input.tests.length - tests.length)
    + Math.max(0, input.lessons.length - lessons.length);
  const nodes: MindNode[] = [
    ...cycles.map((row) => ({
      id: `cycle:${row.id}`,
      kind: 'hypothesis' as const,
      label: (row.hypothesis ?? '').trim() || 'Untitled hypothesis',
      detail: (row.preregistered_outcome ?? '').trim() || 'No preregistered outcome in the ledger.',
      angle: fieldAngle(`cycle:${row.id}`),
      radius: 0.42,
      tone: 'open' as const,
    })),
    ...tests.map((row) => ({
      id: `test:${row.id}`,
      kind: 'test' as const,
      label: (row.variant_label ?? '').trim() || row.external_key || 'Untitled test',
      detail: row.failure_reason?.trim() || row.autopsy?.trim() || row.status,
      angle: fieldAngle(`test:${row.id}`),
      radius: 0.82,
      tone: toneForTest(row.status),
    })),
    ...lessons.map((row) => ({
      id: `lesson:${row.id}`,
      kind: 'lesson' as const,
      label: (row.lesson_type ?? 'lesson').replaceAll('_', ' '),
      detail: (row.summary ?? '').trim() || 'No summary in the ledger.',
      angle: fieldAngle(`lesson:${row.id}`),
      radius: 1.18,
      tone: toneForLesson(row),
    })),
  ];
  const ids = new Set(nodes.map((node) => node.id));
  const links: MindLink[] = [];
  const seen = new Set<string>();
  const add = (from: string, to: string) => {
    if (!ids.has(from) || !ids.has(to) || from === to) return;
    const key = `${from}>${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ from, to });
  };
  for (const test of tests) add(`test:${test.id}`, `cycle:${test.cycle_id}`);
  for (const lesson of lessons) {
    add(`lesson:${lesson.id}`, `cycle:${lesson.cycle_id}`);
    if (lesson.test_id !== null) add(`lesson:${lesson.id}`, `test:${lesson.test_id}`);
  }
  return { nodes, links, hidden };
}

/** Paper prices versus the first stored price of each rule. A single price is not a curve. */
export function paperCurves(rows: readonly PaperSignalRow[]): MindCurve[] {
  const byRule = new Map<string, PaperSignalRow[]>();
  for (const row of rows) {
    if (row.paper_price === null || !(row.paper_price > 0)) continue;
    const list = byRule.get(row.rule_id) ?? [];
    list.push(row);
    byRule.set(row.rule_id, list);
  }
  const curves: MindCurve[] = [];
  for (const [rule, list] of byRule) {
    const ordered = list.slice().sort((a, b) => stamp(a.session_date).localeCompare(stamp(b.session_date)) || (a.paper_price ?? 0) - (b.paper_price ?? 0));
    const anchor = ordered[0]?.paper_price;
    if (ordered.length < 2 || anchor === null || !(anchor > 0)) continue;
    curves.push({
      rule,
      points: ordered.map((row) => ({
        at: Date.parse(`${row.session_date}T21:00:00Z`) / 1000,
        value: ((row.paper_price ?? anchor) / anchor - 1) * 100,
      })),
    });
  }
  return curves.sort((a, b) => a.rule.localeCompare(b.rule));
}
