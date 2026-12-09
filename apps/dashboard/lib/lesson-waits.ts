/**
 * Open lessons and the strategy test each one is linked to.
 * Rows come from public.v_open_lesson_tests. A missing test, status, or age
 * stays null — the desk does not invent a day count.
 * A killed or passed test is not waiting. It needs a disposition.
 */
import type { JsonObjectRow } from './ledger-map';
import { nyCalendarDaysSince } from './waiting-tests';

export type LessonWaitKind = 'waiting' | 'resolved_undisposed' | 'kept_seed' | 'other';

export type LessonWait = {
  lesson_id: number;
  thesis_id: string;
  test_id: number | null;
  test_status: string | null;
  /** New York calendar days since the test row's tested_at. Null when that time is missing. */
  age_days: number | null;
  /** Stored on the test row. Absent on a ledger that has not added the column. */
  failure_reason?: string | null;
  /** Absent until the view reports it. The desk then uses test_status. */
  wait_kind?: LessonWaitKind | null;
  /** New York calendar days since a resolved test. Null while the test is still open. */
  days_since_resolved?: number | null;
  /** Why a kept seed stays open. Absent until the view reports it. */
  seed_reason?: string | null;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function int(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.trunc(parsed);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Open lessons older than this are marked so a stale one is visible in the list. */
export const OPEN_LESSON_STALE_DAYS = 7;

/** The test has a result. The lesson is not waiting on it. */
const TEST_RESOLVED = new Set(['killed', 'survived', 'passed', 'retired', 'lookahead_invalid']);
const TEST_OPEN = new Set(['queued', 'running']);
const WAIT_KINDS = new Set<LessonWaitKind>(['waiting', 'resolved_undisposed', 'kept_seed', 'other']);

/** New York calendar days since the lesson was written. Null when the time is missing. */
export function lessonAgeDays(createdAt: string, nowMs: number): number | null {
  return nyCalendarDaysSince(createdAt, nowMs);
}

export function lessonAgeLine(createdAt: string, nowMs: number): string | null {
  const days = lessonAgeDays(createdAt, nowMs);
  if (days === null) return null;
  if (days <= 0) return 'Opened today';
  if (days === 1) return 'Open 1 day';
  return `Open ${days} days`;
}

export function mapLessonWaits(rows: readonly JsonObjectRow[] | unknown): LessonWait[] {
  if (!Array.isArray(rows)) return [];
  const out: LessonWait[] = [];
  for (const raw of rows) {
    const row = record(raw);
    if (!row) continue;
    const lessonId = int(row.lesson_id);
    const thesisId = text(row.thesis_id);
    if (lessonId === null || lessonId <= 0 || !thesisId) continue;
    const testId = int(row.test_id);
    const kind = text(row.wait_kind);
    const item: LessonWait = {
      lesson_id: lessonId,
      thesis_id: thesisId,
      test_id: testId !== null && testId > 0 ? testId : null,
      test_status: text(row.test_status),
      age_days: int(row.age_days),
    };
    const reason = text(row.failure_reason);
    if (reason) item.failure_reason = reason;
    if (kind && WAIT_KINDS.has(kind as LessonWaitKind)) item.wait_kind = kind as LessonWaitKind;
    if ('days_since_resolved' in row) item.days_since_resolved = int(row.days_since_resolved);
    const seed = text(row.seed_reason);
    if (seed) item.seed_reason = seed;
    out.push(item);
  }
  return out;
}

/** The code stored before a colon, when it is one token. A sentence stays off the line. */
export function storedKillCode(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const head = reason.split(':')[0]?.trim() ?? '';
  if (!head || head.length > 48 || /\s/.test(head)) return null;
  return head;
}

function resolvedAgo(days: number | null | undefined): string | null {
  if (days === null || days === undefined || days < 0) return null;
  if (days === 0) return 'today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

const STATUS_WORD: Record<string, string> = {
  killed: 'killed',
  survived: 'survived',
  passed: 'passed',
  retired: 'retired',
  lookahead_invalid: 'lookahead invalid',
};

function waitingLine(wait: LessonWaitView): string | null {
  if (wait.test_id === null) return null;
  const id = wait.test_id;
  const status = wait.test_status?.trim().toLowerCase() ?? null;
  if (status === 'running') return `Waiting on test ${id}, still running`;
  if (status === null) return `Waiting on test ${id}`;
  if (status !== 'queued') return null;
  if (wait.age_days === null || wait.age_days < 0) return `Waiting on test ${id}, still queued`;
  if (wait.age_days === 0) return `Waiting on test ${id}, queued today`;
  const word = wait.age_days === 1 ? 'day' : 'days';
  return `Waiting on test ${id}, queued ${wait.age_days} ${word}`;
}

function dispositionLine(wait: LessonWaitView): string | null {
  if (wait.test_id === null) return null;
  const status = wait.test_status?.trim().toLowerCase() ?? '';
  const word = STATUS_WORD[status] ?? (status || 'resolved');
  const bits = [`Test ${wait.test_id} ${word}`];
  const code = storedKillCode(wait.failure_reason);
  if (code) bits.push(code);
  const ago = resolvedAgo(wait.days_since_resolved ?? wait.age_days);
  if (ago) bits.push(ago);
  return bits.join(', ');
}

function keptLine(wait: LessonWaitView): string {
  const reason = wait.seed_reason?.trim() ?? '';
  const short = reason && reason.length <= 80 ? reason : null;
  const queued = waitingLine(wait);
  if (queued && wait.seed_reason) return `Kept as a seed. ${queued}`;
  if (short) return `Kept as a seed. ${short}`;
  return 'Kept as a seed';
}

/**
 * Fill a missing kill reason from the strategy test row the desk already loaded.
 * Does not invent a reason the test did not store.
 */
export type LessonWaitView = Pick<LessonWait, 'test_id' | 'test_status' | 'age_days'> & Partial<
  Pick<LessonWait, 'failure_reason' | 'wait_kind' | 'days_since_resolved' | 'seed_reason'>
>;

export function lessonWaitWithReason(
  wait: LessonWait | null | undefined,
  failureReason: string | null | undefined,
): LessonWait | null {
  if (!wait) return null;
  if (wait.failure_reason || !failureReason?.trim()) return wait;
  return { ...wait, failure_reason: failureReason.trim() };
}

/**
 * Plain Book line. A queued or running test is waiting. A resolved test needs
 * a disposition. A kept seed says so. A missing age stays off the line.
 */
export function lessonWaitLine(
  wait: LessonWaitView | null | undefined,
): string | null {
  if (!wait) return null;
  const group = openLessonGroup(wait);
  if (group === 'kept') return keptLine(wait);
  if (group === 'needs_disposition') return dispositionLine(wait);
  if (group === 'waiting') {
    const line = waitingLine(wait);
    if (!line) return null;
    if (wait.seed_reason) return `Kept as a seed. ${line}`;
    return line;
  }
  return null;
}

export type OpenLessonGroup = 'ready' | 'waiting' | 'needs_disposition' | 'kept';

/**
 * Where an open lesson sits. Waiting is a queued or running test, or a named
 * test whose row is not stored yet. A resolved test needs a disposition.
 * A kept seed is neither. Anything else is ready to write into the playbook.
 */
export function openLessonGroup(wait: LessonWaitView | null | undefined): OpenLessonGroup {
  if (!wait) return 'ready';
  if (wait.wait_kind === 'kept_seed') return 'kept';
  if (wait.wait_kind === 'resolved_undisposed') return 'needs_disposition';
  if (wait.wait_kind === 'waiting') return wait.test_id === null ? 'ready' : 'waiting';
  if (wait.test_id === null) return 'ready';
  const status = wait.test_status?.trim().toLowerCase() ?? null;
  if (status && TEST_RESOLVED.has(status)) return 'needs_disposition';
  if (status === null || TEST_OPEN.has(status)) return 'waiting';
  return 'ready';
}
