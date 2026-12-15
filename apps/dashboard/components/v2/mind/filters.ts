/** Mind's item types and filter keys, without Zod, for the client bundle. */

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
