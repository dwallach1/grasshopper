import * as z from 'zod';

/**
 * Mind, as data: what QUANTANAMO believes (theses + belief_updates), what it has
 * tested (strategy_tests) and what it has learned (research_lessons). Every item
 * keeps the table, row and column it was copied from. Text is stored text.
 */

const RESTRICTED = /\bPLTR\b|palantir/i;
/** Other desks share these tables. Their thesis ids carry their venue. */
const OTHER_DESKS = /^(meme_|sports_|weather_|nfl-|crypto$)/;

export type MindRef = { readonly table: string; readonly row_id: string; readonly column: string; readonly observed_at: string | null };

export type TestStatus = 'killed' | 'survived' | 'retired' | 'placeholder' | 'lookahead_invalid' | 'other';

export type MindItem =
  | {
      readonly kind: 'test';
      readonly id: string;
      readonly at: string | null;
      readonly status: TestStatus;
      readonly title: string;
      readonly text: string | null;
      readonly totalReturn: number | null;
      readonly maxDrawdown: number | null;
      readonly window: string | null;
      readonly ref: MindRef;
    }
  | {
      readonly kind: 'lesson';
      readonly id: string;
      readonly at: string | null;
      readonly status: 'active' | 'retired';
      readonly title: string;
      readonly text: string;
      readonly thesis: string | null;
      readonly retireReason: string | null;
      readonly ref: MindRef;
    }
  | {
      readonly kind: 'belief';
      readonly id: string;
      readonly at: string | null;
      readonly status: 'up' | 'down' | 'flat';
      readonly title: string;
      readonly text: string | null;
      readonly prior: number | null;
      readonly next: number | null;
      readonly ref: MindRef;
    };

export type ThesisCard = {
  readonly id: string;
  readonly name: string;
  readonly status: string | null;
  readonly confidence: number | null;
  readonly summary: string | null;
  readonly falsifier: string | null;
  readonly paperOnly: boolean;
  readonly updatedAt: string | null;
  /** Stored confidence after each belief update, oldest first. */
  readonly path: readonly { readonly at: string; readonly value: number }[];
  readonly ref: MindRef;
};

export type MindModel = {
  readonly generatedAt: string;
  readonly theses: readonly ThesisCard[];
  readonly items: readonly MindItem[];
  readonly testCounts: Readonly<Record<TestStatus, number>>;
  readonly lessonCounts: { readonly active: number; readonly retired: number };
  readonly beliefCount: number;
  readonly withheld: Readonly<Record<string, number>>;
};

const Id = z.union([z.string(), z.number()]).transform((value) => String(value));
const Text = z.string().nullable().optional().transform((value) => (value === undefined || value === null || value.trim() === '' ? null : value));
const Num = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  });
const At = z
  .string()
  .nullable()
  .optional()
  .transform((value) => {
    if (value === undefined || value === null) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  });

const ThesisRow = z.object({
  id: Id,
  name: Text,
  summary: Text,
  status: Text,
  confidence: Num,
  falsifier: Text,
  paper_only: z.boolean().nullable().optional(),
  updated_at: At,
});
const TestRow = z.object({
  id: Id,
  external_key: Text,
  variant_label: Text,
  status: Text,
  total_return: Num,
  max_drawdown: Num,
  failure_reason: Text,
  autopsy: Text,
  tested_at: At,
  window_start: Text,
  window_end: Text,
});
const LessonRow = z.object({
  id: Id,
  thesis_id: Text,
  lesson_type: Text,
  summary: Text,
  created_at: At,
  retired_at: At,
  retire_reason: Text,
});
const BeliefRow = z.object({
  id: Id,
  thesis_id: Text,
  prior_confidence: Num,
  new_confidence: Num,
  rationale: Text,
  observed_at: At,
  created_at: At,
});
const MindHistorySchema = z.object({
  generated_at: z.string(),
  theses: z.array(ThesisRow),
  tests: z.array(TestRow),
  lessons: z.array(LessonRow),
  beliefs: z.array(BeliefRow),
  withheld_restricted: z.record(z.string(), z.number()).optional(),
});

export type MindHistory = z.infer<typeof MindHistorySchema>;

/** The fixture or any ledger read, checked once at the boundary. Null when it does not parse. */
export function parseMindHistory(text: string): MindHistory | null {
  try {
    // SAFETY: JSON.parse yields the wire document; MindHistorySchema rejects it before any field is read.
    const wire = JSON.parse(text) as unknown;
    const parsed = MindHistorySchema.safeParse(wire);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const STATUSES: readonly TestStatus[] = ['killed', 'survived', 'retired', 'placeholder', 'lookahead_invalid'];

function testStatus(text: string | null): TestStatus {
  for (const status of STATUSES) if (status === text) return status;
  return 'other';
}

function clean(serialized: string): boolean {
  return !RESTRICTED.test(serialized);
}

export function isQuantThesis(id: string | null): boolean {
  return id !== null && !OTHER_DESKS.test(id);
}

export function buildMind(history: MindHistory): MindModel {
  const withheld = new Map<string, number>(Object.entries(history.withheld_restricted ?? {}));
  const keep = <Row,>(name: string, rows: readonly Row[]): Row[] => {
    const kept = rows.filter((row) => clean(JSON.stringify(row)));
    if (kept.length !== rows.length) withheld.set(name, (withheld.get(name) ?? 0) + rows.length - kept.length);
    return kept;
  };

  const thesesRows = keep('theses', history.theses).filter((row) => isQuantThesis(row.id));
  const quantIds = new Set(thesesRows.map((row) => row.id));
  const beliefRows = keep('belief_updates', history.beliefs).filter((row) => quantIds.has(row.thesis_id ?? ''));

  const paths = new Map<string, { at: string; value: number }[]>();
  for (const row of beliefRows) {
    const thesis = row.thesis_id;
    const at = row.observed_at ?? row.created_at;
    const value = row.new_confidence;
    if (thesis === null || at === null || value === null) continue;
    const list = paths.get(thesis) ?? [];
    list.push({ at, value });
    paths.set(thesis, list);
  }

  const theses: ThesisCard[] = thesesRows
    .map((row) => {
      const id = row.id;
      const path = (paths.get(id) ?? []).sort((a, b) => (a.at < b.at ? -1 : 1));
      return {
        id,
        name: row.name ?? id,
        status: row.status,
        confidence: row.confidence,
        summary: row.summary,
        falsifier: row.falsifier,
        paperOnly: row.paper_only === true,
        updatedAt: row.updated_at,
        path,
        ref: { table: 'theses', row_id: id, column: 'confidence', observed_at: row.updated_at },
      };
    })
    .sort((a, b) => ((b.updatedAt ?? '') < (a.updatedAt ?? '') ? -1 : 1));

  const items: MindItem[] = [];
  const testCounts = { killed: 0, survived: 0, retired: 0, placeholder: 0, lookahead_invalid: 0, other: 0 } satisfies Record<TestStatus, number>;
  for (const row of keep('strategy_tests', history.tests)) {
    const id = row.id;
    const status = testStatus(row.status);
    testCounts[status] += 1;
    const from = row.window_start;
    const to = row.window_end;
    const text = row.failure_reason ?? row.autopsy;
    items.push({
      kind: 'test',
      id,
      at: row.tested_at,
      status,
      title: row.variant_label ?? row.external_key ?? 'test ' + id,
      text,
      totalReturn: row.total_return,
      maxDrawdown: row.max_drawdown,
      window: from !== null && to !== null ? from + ' → ' + to : null,
      ref: { table: 'strategy_tests', row_id: id, column: row.failure_reason !== null ? 'failure_reason' : 'autopsy', observed_at: row.tested_at },
    });
  }
  const lessonCounts = { active: 0, retired: 0 };
  for (const row of keep('research_lessons', history.lessons)) {
    const id = row.id;
    const text = row.summary;
    if (text === null) continue;
    const retired = row.retired_at !== null;
    if (retired) lessonCounts.retired += 1;
    else lessonCounts.active += 1;
    items.push({
      kind: 'lesson',
      id,
      at: row.created_at,
      status: retired ? 'retired' : 'active',
      title: (row.lesson_type ?? 'lesson').replace(/_/g, ' '),
      text,
      thesis: row.thesis_id,
      retireReason: row.retire_reason,
      ref: { table: 'research_lessons', row_id: id, column: 'summary', observed_at: row.created_at },
    });
  }
  for (const row of beliefRows) {
    const id = row.id;
    const prior = row.prior_confidence;
    const next = row.new_confidence;
    const thesis = row.thesis_id ?? '';
    items.push({
      kind: 'belief',
      id,
      at: row.observed_at ?? row.created_at,
      status: prior === null || next === null || prior === next ? 'flat' : next > prior ? 'up' : 'down',
      title: theses.find((card) => card.id === thesis)?.name ?? thesis,
      text: row.rationale?.trim() ?? null,
      prior,
      next,
      ref: { table: 'belief_updates', row_id: id, column: 'rationale', observed_at: row.observed_at },
    });
  }
  items.sort((a, b) => ((b.at ?? '') < (a.at ?? '') ? -1 : (b.at ?? '') > (a.at ?? '') ? 1 : 0));

  return { generatedAt: history.generated_at, theses, items, testCounts, lessonCounts, beliefCount: beliefRows.length, withheld: Object.fromEntries(withheld) };
}

export type MindFilter = 'all' | 'beliefs' | 'lessons' | 'survived' | 'killed' | 'retired' | 'retired-lessons';

/** The data-* attributes the filter reads. One function so the counts and the CSS agree. */
export function filterKeys(item: MindItem): MindFilter[] {
  if (item.kind === 'belief') return ['all', 'beliefs'];
  if (item.kind === 'lesson') return item.status === 'retired' ? ['all', 'lessons', 'retired-lessons'] : ['all', 'lessons'];
  if (item.status === 'killed') return ['all', 'killed'];
  if (item.status === 'survived') return ['all', 'survived'];
  if (item.status === 'retired') return ['all', 'retired'];
  return ['all'];
}

export type FilterCounts = Record<MindFilter, number>;

export function filterCounts(items: readonly MindItem[]) {
  const counts = { all: 0, beliefs: 0, lessons: 0, survived: 0, killed: 0, retired: 0, 'retired-lessons': 0 } satisfies FilterCounts;
  for (const item of items) for (const key of filterKeys(item)) counts[key] += 1;
  return counts;
}
