/**
 * Ledger watchdog: read-only backstop for the retired position monitor.
 * Reads public.v_ledger_watchdog (counts), v_invalidation_breaches and
 * v_open_lots_missing_invalidation. Never invents a mark: a lot without a
 * ledger mark is never a breach. Missing views serve an unavailable, zeroed payload.
 */
import {
  isEquityMarkSession,
  usEquityMarkSession,
  type EquityMarkSession,
} from '@quantanamo/contracts/market-calendar';

import type { MoneyUnit } from './money-units';

export const WATCHDOG_LIST_LIMIT = 50;

/**
 * An actionable breach escalates on the second check, or when the first real print
 * is this old. Long enough that the run which wrote the print does not escalate
 * itself. Short of the ~2h the 10/8 NBIS and CODA exits waited.
 */
export const BREACH_ESCALATION_WINDOW_MS = 15 * 60 * 1000;

/** PostgREST reads (operator /bundle, public bundle, desk-public-rest). */
export const WATCHDOG_QUERIES = {
  summary: 'v_ledger_watchdog?select=*',
  breaches: `v_invalidation_breaches?select=steward,lot_table,lot_id,instrument,unit,thesis_id,invalidation_price,mark,mark_at,mark_age_minutes,action_hint,mark_session,first_seen_at,breach_age_minutes,check_count,escalated,escalation,sentence&order=mark_at.desc&limit=${WATCHDOG_LIST_LIMIT}`,
  missing: `v_open_lots_missing_invalidation?select=steward,lot_table,lot_id,instrument,unit,thesis_id,mark,mark_at,opened_at&order=opened_at.asc&limit=${WATCHDOG_LIST_LIMIT}`,
  issues: `v_ledger_integrity?select=check_name,severity,steward,ref_table,ref_id,instrument,detail,at&order=at.desc.nullslast&limit=${WATCHDOG_LIST_LIMIT}`,
} as const;

export type WatchdogLot = {
  steward: string;
  lot_table: string;
  lot_id: string;
  instrument: string;
  unit: MoneyUnit;
  thesis_id: string | null;
  invalidation_price: number | null;
  mark: number | null;
  mark_at: string | null;
  action_hint: string | null;
  /**
   * Equity mark session (`pre` / `rth` / `post` / `closed`) from v_invalidation_breaches.mark_session,
   * or derived from mark_at when the view predates it. Null for prediction markets and memes (24/7).
   */
  mark_session: EquityMarkSession | null;
  /** First real print under the line. Null until a mark is persisted. */
  first_seen_at: string | null;
  /** Minutes since `first_seen_at`. Null when that print was never stored. */
  breach_age_minutes: number | null;
  check_count: number;
  escalated: boolean;
  escalation: 'next_check' | 'window' | null;
  /** Plain sell-now line from the view, when escalated. */
  sentence: string | null;
};

export type EscalatedBreach = {
  steward: string;
  lot_table: string;
  lot_id: string;
  instrument: string;
  first_seen_at: string;
  breach_age_minutes: number;
  escalation: 'next_check' | 'window';
  sentence: string;
};

export type BreachPrint = { at: string; price: number | null };

export type BreachReplay = {
  checks: number;
  first_seen_at: string | null;
  second_seen_at: string | null;
  as_of: string | null;
  breach_age_minutes: number | null;
  escalated: boolean;
  escalation: 'next_check' | 'window' | null;
  sentence: string | null;
};

export type WatchdogIssue = {
  check_name: string;
  severity: string;
  steward: string;
  ref_table: string;
  ref_id: string;
  instrument: string | null;
  detail: string;
  at: string | null;
};

/**
 * Open risk to invalidation vs the 10%-of-book budget, per steward (v_exposure_usage, carried in the
 * v_ledger_watchdog `exposure` summary). Book units. `over` = headroom below zero.
 */
export type ExposureUsage = {
  steward: 'quantanamo' | 'oddsborne' | 'bandit';
  unit: MoneyUnit;
  open_risk: number;
  risk_budget: number;
  used_share: number | null;
  headroom: number;
  over: boolean;
  /** 'to_invalidation' | 'full_notional' once the view reports it. */
  risk_basis: string | null;
};

const EXPOSURE_ORDER = ['quantanamo', 'oddsborne', 'bandit'] as const;

export type LearningGapSteward = (typeof EXPOSURE_ORDER)[number];

/** Per-steward count of closed lots still waiting on a lesson. Not a trading breach. */
export type LearningGapCounts = Record<LearningGapSteward, number>;

export type LearningGapLot = {
  steward: LearningGapSteward;
  lot_table: string;
  lot_id: string;
};

/** One closed equity clip past a trading day with no episode-id lesson, belief, or disposition. */
export type ClosedClipMissing = {
  symbol: string;
  closed_at: string;
  thesis_id: string;
};

/**
 * Episode-id feedback for equity clips closed in the last 14 days.
 * `learning_gaps.quantanamo` is `missing_after_1_trading_day.length`.
 * Does not change `ok` on /api/health.
 */
export type ClosedClipFeedback = {
  closed_14d: number;
  with_lesson: number;
  with_belief: number;
  missing_after_1_trading_day: ClosedClipMissing[];
};

/** One open lesson whose test has already resolved. */
export type ResolvedTestLesson = {
  lesson_id: number;
  test_id: number;
  test_status: string;
  failure_reason: string | null;
  /** New York calendar days since the test resolved. Null when tested_at was not stored. */
  days_since_resolved: number | null;
};

/**
 * Open lessons on a resolved test that are not retired, incorporated, or kept
 * as a seed. `past_grace` is the learning gap: at least 3 days since the test
 * resolved. Does not change `ok` on /api/health.
 */
export type ResolvedTestUndisposed = {
  n: number;
  past_grace: number;
  grace_days: number;
  gap: boolean;
  lessons: ResolvedTestLesson[];
};

/** One survived test with no citing belief and no disposition. */
export type SurvivedTestUnboundRow = {
  test_id: number;
  variant_label: string | null;
  lesson_id: number | null;
  age_hours: number | null;
  /** New York calendar days since tested_at. */
  age_days: number | null;
};

/**
 * Survived tests older than 24 hours that are not bound to a belief and have
 * no forward-check or bound disposition. Does not change `ok` on /api/health.
 */
export type SurvivedTestUnbound = {
  n: number;
  gap: boolean;
  tests: SurvivedTestUnboundRow[];
};

/** Parchment line. The test id and lesson id only. No price and no dollar P/L. */
export function survivedUnboundLine(row: SurvivedTestUnboundRow): string {
  const bits = [`Test ${row.test_id}`];
  if (row.variant_label) bits.push(row.variant_label);
  if (row.lesson_id) bits.push(`lesson ${row.lesson_id}`);
  if (row.age_days === 0) bits.push('survived today');
  else if (row.age_days === 1) bits.push('1 day ago');
  else if (row.age_days !== null && row.age_days > 1) bits.push(`${row.age_days} days ago`);
  return bits.join(', ');
}

export const EMPTY_LEARNING_GAPS: LearningGapCounts = {
  quantanamo: 0,
  oddsborne: 0,
  bandit: 0,
};

/** Decisions that cannot be scored (no market, side, or price). Not a trading breach. */
export type UnscoreableDecisionCounts = LearningGapCounts;

export const EMPTY_UNSCOREABLE_DECISIONS: UnscoreableDecisionCounts = {
  quantanamo: 0,
  oddsborne: 0,
  bandit: 0,
};

export type StaleQueuedThesis = {
  thesis_id: string;
  /** `quantanamo`, `oddsborne`, `bandit`, or `unknown` when the domain assignment is missing. */
  steward: string;
  n: number;
};

export type StaleQueuedTests = {
  n: number;
  quantanamo: number;
  oddsborne: number;
  bandit: number;
  unknown: number;
  theses: StaleQueuedThesis[];
};

export type OntologyFreshness = {
  last_first_seen_at: string | null;
  /** max(ontology_candidates.last_seen_at). Null when the view has not said. */
  last_seen_at: string | null;
  /** Newest bookmark timestamp or research lesson created_at. */
  newest_evidence_at: string | null;
  /** Hours from last_seen_at to newest_evidence_at. Negative when candidates are ahead. */
  lag_hours: number | null;
  /**
   * True when the proposer has not run, or newer notes arrived after the last
   * run that considered them. Older rows used candidate last_seen_at instead.
   */
  lagging: boolean;
  created_7d: number;
  pending: number;
  starved: boolean;
  /**
   * True when no candidate was first seen in 72 hours and a bookmark or lesson
   * is newer than that. A learning-loop flag. Does not change `/api/health` ok.
   * Absent on a watchdog row from before this flag.
   */
  learning_loop?: boolean;
  /**
   * Names on a recent lot or earnings sheet with no sector row.
   * `symbols` is present only for a caller that can already read that table.
   * The public desk publishes the count, the window, and the age.
   * `line` is set when the oldest gap is more than 24 hours.
   */
  sector_gaps?: SectorGapSummary;
  /**
   * Why the grind is quiet. `sector_gaps` when names are missing a sector.
   * `no_new_keys` when the last pass proposed nothing and every name already
   * has a sector. Null when the grind is not quiet, or the last pass did
   * propose and the sector count is zero. Absent on an older row.
   */
  learning_loop_reason?: OntologyGrindReason | null;
  /** Last successful proposer run. Absent on a watchdog row from before the run log. */
  last_run_at?: string | null;
  /** Newest note the last run had in front of it. */
  evidence_through?: string | null;
  considered?: number | null;
  proposed?: number | null;
  skipped?: number | null;
};

/** Count of earnings names with no sector row. Tickers stay off the public desk. */
export type SectorGapSummary = {
  n: number;
  window_days: number;
  /** Sorted tickers, at most 30. Omitted on the public desk. */
  symbols?: string[];
  /** When the oldest gap first showed up on a lot or a sheet. Null when n is 0. */
  oldest_at?: string | null;
  /** Hours since oldest_at. One decimal. Null when n is 0. */
  oldest_age_hours?: number | null;
  /**
   * Set when the oldest gap is more than 24 hours. Names no ticker.
   * Null when the gaps are younger than that, or there are none.
   */
  line?: string | null;
};

export type OntologyGrindReason = 'sector_gaps' | 'no_new_keys';

export type ResearchIdSequence = {
  max_id: number | null;
  last_value: number | null;
  is_called: boolean;
  lagging: boolean;
};

/** Identity sequence versus max(id). Null when the watchdog column is absent. */
export type ResearchIdSequences = {
  research_cycles: ResearchIdSequence;
  research_lessons: ResearchIdSequence;
};

/**
 * A chain is not taking when a later lesson broke the rule.
 * Holding: the later lessons say the rule stood.
 * Refining: they only narrow it.
 * Costing: after the rule was last written, the later lessons only say it was
 * followed, and those passes left winners behind.
 * A shipped fix is watched until a later lesson breaks the rule again.
 */
export type RuleNotTakingStatus =
  | 'not_taking'
  | 'holding'
  | 'refining'
  | 'costing'
  | 'fix_shipped_watching'
  | 'fix_failed';

/**
 * An incorporated lesson that was taught again at least twice.
 * `lesson_ids` is the chain, oldest first. `summary` is the newest lesson
 * that belongs only to this chain. A later lesson shared with another chain
 * is not the representative.
 * `came_back` is how many lessons followed the first.
 * `violations` is how many of those broke the rule. A lesson with no role is
 * `unclassified`: it is not a break, and it does not by itself mark the chain
 * not taking.
 * `rule_costs` is how many later lessons say the rule was followed and the
 * pass left a winner behind. `cost_summaries` are those lesson texts.
 * `fix_ref` and `shipped_at` are null when no fix is recorded.
 * `failed_lesson_id` is the lesson after the fix that broke the rule.
 * Only `not_taking` and `fix_failed` are the alarm. `costing` is a review.
 * Does not change `/api/health` ok.
 */
export type RuleNotTaking = {
  lesson_ids: number[];
  thesis_id: string;
  summary: string;
  came_back: number;
  violations: number;
  /** Later lessons with no role. Not a break. */
  unclassified: number;
  rule_costs: number;
  cost_summaries: string[];
  fix_ref: string | null;
  shipped_at: string | null;
  status: RuleNotTakingStatus;
  failed_lesson_id: number | null;
};

/** The chain is an alarm when the rule was broken and has not been shown holding since. */
export function ruleNotTakingIsAlarm(status: string | null | undefined): boolean {
  return status === 'not_taking' || status === 'fix_failed';
}

/** Later lessons that cite this one, directly or through the ones in between. */
export type LessonCameBack = {
  lesson_id: number;
  came_back: number;
};

/**
 * Whether the latest entry session has an earnings_sheet research_queue row.
 * `stale` is true when it does not. `sessions_missed` counts NYSE sessions
 * after the last covered entry session through that latest session.
 * Null when the column is absent. Does not change `/api/health` ok.
 */
export type EarningsSheetStale = {
  stale: boolean;
  last_sheet_at: string | null;
  sessions_missed: number | null;
  latest_entry_session: string | null;
};

/**
 * One parchment sentence when the earnings sheet has no row for the latest
 * entry session. Absent when the sheet is current or the column was not on
 * the row. Does not invent a time or a count.
 */
export function earningsSheetStaleLine(row: EarningsSheetStale | null): string | null {
  if (!row || row.stale !== true) return null;
  const missed = row.sessions_missed;
  const missedText = typeof missed === 'number' && Number.isFinite(missed)
    ? (Math.trunc(missed) === 1 ? '1 session missed.' : `${Math.trunc(missed)} sessions missed.`)
    : null;
  const day = ontologyFreshnessDay(row.last_sheet_at);
  if (day && missedText) return `The earnings sheet is stale. Last sheet ${day}. ${missedText}`;
  if (day) return `The earnings sheet is stale. Last sheet ${day}.`;
  if (missedText) return `The earnings sheet is stale. ${missedText}`;
  return 'The earnings sheet has no row for the latest entry session.';
}

export type UnnamedPassReversalRow = {
  symbol: string;
  lot_id: string;
  prior_decision_id: string;
  passed_on: string;
  bought_on: string;
};

export type UnnamedPassReversals = {
  n: number;
  lines: string[];
  rows: UnnamedPassReversalRow[];
};

/** A later open lesson that narrows the parent, or pushes back on it. */
export type LessonCompoundingCaveat = {
  lesson_id: number;
  role: 'refinement' | 'violation';
  summary: string;
};

/**
 * An open lesson cited again by at least two later confirmations.
 * `research_lesson_repeats` is the link: the later row's `lineage_role`
 * is `confirmation`. Caveats are open refinements or violations on that link.
 */
export type ReadyToFoldLesson = {
  lesson_id: number;
  summary: string;
  created_at: string | null;
  open_days: number | null;
  confirmations: number;
  confirmation_ids: number[];
  caveats: LessonCompoundingCaveat[];
};

/** The oldest lesson that is still open: not incorporated and not retired. */
export type OldestOpenLesson = {
  lesson_id: number;
  summary: string;
  created_at: string | null;
  open_days: number;
};

/**
 * An open lesson older than two weeks that no later lesson cites.
 * It never got a second case, so it still needs a test or to be set aside.
 */
export type NeedsDispositionLesson = {
  lesson_id: number;
  summary: string;
  created_at: string | null;
  open_days: number;
};

/**
 * Lesson writes versus playbook folds, plus lessons that have sat open.
 * `stalled` and `reason` come from the ledger function. A missing column is
 * null, not a quiet zero. Age fields added after the first compounding
 * block stay null when that payload did not send them.
 */
export type LessonCompounding = {
  lessons_7d: number;
  playbook_rules_7d: number;
  non_rescore_beliefs_7d: number;
  /** Beliefs whose confidence changed, plus playbook rules. Null when the payload omitted it. */
  confidence_moves_7d: number | null;
  /** Zero-delta trade-close rows and backfills. Not learning. Null when the payload omitted it. */
  records_7d: number | null;
  open_lessons: number;
  /** Trade-close lessons that already have an episode-linked belief. Null when omitted. */
  recorded_lessons: number | null;
  /** Lessons kept as a seed. Null when omitted. */
  kept_seeds: number | null;
  open_lessons_older_than_7d: number;
  open_lessons_older_than_14d: number | null;
  open_lessons_older_than_30d: number | null;
  /** Open lessons older than two weeks, as of a week ago. Null when the payload omitted it. */
  open_lessons_older_than_14d_prior_week: number | null;
  days_since_last_incorporation: number | null;
  oldest_open_lesson: OldestOpenLesson | null;
  needs_disposition_n: number | null;
  needs_disposition: NeedsDispositionLesson[];
  ready_to_fold: ReadyToFoldLesson[];
  stalled: boolean;
  reason: string | null;
};

/**
 * The sentences already written on the ledger. Absent when the column was
 * not on the row. A blank fact is not a sentence.
 */
export function unnamedPassReversals(value: unknown): UnnamedPassReversals | null {
  const bag = record(value);
  if (!bag) return null;
  const n = optionalCount(bag.n);
  if (n === null) return null;
  const lines = Array.isArray(bag.lines)
    ? bag.lines.filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
    : [];
  const rows = Array.isArray(bag.rows)
    ? bag.rows.flatMap((row) => {
      const item = record(row);
      const symbol = str(item?.symbol);
      const lotId = str(item?.lot_id);
      const prior = str(item?.prior_decision_id);
      const passed = str(item?.passed_on);
      const bought = str(item?.bought_on);
      if (!symbol || !lotId || !prior || !passed || !bought) return [];
      return [{
        symbol,
        lot_id: lotId,
        prior_decision_id: prior,
        passed_on: passed,
        bought_on: bought,
      }];
    })
    : [];
  return { n, lines, rows };
}

function caveatRole(value: unknown): LessonCompoundingCaveat['role'] | null {
  const named = str(value);
  if (named === 'refinement' || named === 'violation') return named;
  return null;
}

function readyToFoldLesson(row: Record<string, unknown>): ReadyToFoldLesson | null {
  const lessonId = optionalCount(row.lesson_id);
  const summary = str(row.summary);
  const confirmations = optionalCount(row.confirmations);
  if (lessonId === null || lessonId <= 0 || !summary || confirmations === null || confirmations < 2) return null;
  const openDaysRaw = row.open_days;
  const openDays = openDaysRaw === null || openDaysRaw === undefined || openDaysRaw === ''
    ? null
    : optionalCount(openDaysRaw);
  if (openDaysRaw !== null && openDaysRaw !== undefined && openDaysRaw !== '' && openDays === null) return null;
  const caveats: LessonCompoundingCaveat[] = [];
  for (const item of rows(jsonValue(row.caveats))) {
    const caveatId = optionalCount(item.lesson_id);
    const role = caveatRole(item.role);
    const text = str(item.summary);
    if (caveatId === null || caveatId <= 0 || !role || !text) continue;
    caveats.push({ lesson_id: caveatId, role, summary: text });
  }
  return {
    lesson_id: lessonId,
    summary,
    created_at: str(row.created_at),
    open_days: openDays,
    confirmations,
    confirmation_ids: idList(row.confirmation_ids),
    caveats,
  };
}

/** Ledger compounding block. Absent when the column was not on the row, or the shape is incomplete. */
export function lessonCompounding(value: unknown): LessonCompounding | null {
  const bag = record(jsonValue(value));
  if (!bag || !('stalled' in bag)) return null;
  const lessons = optionalCount(bag.lessons_7d);
  const playbook = optionalCount(bag.playbook_rules_7d);
  const nonRescore = optionalCount(bag.non_rescore_beliefs_7d);
  const open = optionalCount(bag.open_lessons);
  const older = optionalCount(bag.open_lessons_older_than_7d);
  if (lessons === null || playbook === null || nonRescore === null || open === null || older === null) return null;
  const daysRaw = bag.days_since_last_incorporation;
  const days = daysRaw === null || daysRaw === undefined || daysRaw === '' ? null : optionalCount(daysRaw);
  if (daysRaw !== null && daysRaw !== undefined && daysRaw !== '' && days === null) return null;
  const ready: ReadyToFoldLesson[] = [];
  for (const item of rows(jsonValue(bag.ready_to_fold))) {
    const parsed = readyToFoldLesson(item);
    if (parsed) ready.push(parsed);
  }
  const stalled = flag(bag.stalled);
  const needs: NeedsDispositionLesson[] = [];
  for (const item of rows(jsonValue(bag.needs_disposition))) {
    const parsed = needsDispositionLesson(item);
    if (parsed) needs.push(parsed);
  }
  return {
    lessons_7d: lessons,
    playbook_rules_7d: playbook,
    non_rescore_beliefs_7d: nonRescore,
    confidence_moves_7d: optionalPresentCount(bag, 'confidence_moves_7d'),
    records_7d: optionalPresentCount(bag, 'records_7d'),
    open_lessons: open,
    recorded_lessons: optionalPresentCount(bag, 'recorded_lessons'),
    kept_seeds: optionalPresentCount(bag, 'kept_seeds'),
    open_lessons_older_than_7d: older,
    open_lessons_older_than_14d: optionalPresentCount(bag, 'open_lessons_older_than_14d'),
    open_lessons_older_than_30d: optionalPresentCount(bag, 'open_lessons_older_than_30d'),
    open_lessons_older_than_14d_prior_week: optionalPresentCount(bag, 'open_lessons_older_than_14d_prior_week'),
    days_since_last_incorporation: days,
    oldest_open_lesson: oldestOpenLesson(bag.oldest_open_lesson),
    needs_disposition_n: optionalPresentCount(bag, 'needs_disposition_n'),
    needs_disposition: needs,
    ready_to_fold: ready,
    stalled,
    reason: stalled ? str(bag.reason) : null,
  };
}

/** A count the ledger sent, or null when that key was not on the row. */
function optionalPresentCount(bag: Record<string, unknown>, key: string): number | null {
  if (!(key in bag) || bag[key] === null || bag[key] === undefined || bag[key] === '') return null;
  return optionalCount(bag[key]);
}

function needsDispositionLesson(row: Record<string, unknown>): NeedsDispositionLesson | null {
  const lessonId = optionalCount(row.lesson_id);
  const summary = str(row.summary);
  const openDays = optionalCount(row.open_days);
  if (lessonId === null || lessonId <= 0 || !summary || openDays === null) return null;
  return {
    lesson_id: lessonId,
    summary,
    created_at: str(row.created_at),
    open_days: openDays,
  };
}

function oldestOpenLesson(value: unknown): OldestOpenLesson | null {
  if (value === null || value === undefined) return null;
  const row = record(jsonValue(value));
  if (!row) return null;
  const lessonId = optionalCount(row.lesson_id);
  const summary = str(row.summary);
  const openDays = optionalCount(row.open_days);
  if (lessonId === null || lessonId <= 0 || !summary || openDays === null) return null;
  return {
    lesson_id: lessonId,
    summary,
    created_at: str(row.created_at),
    open_days: openDays,
  };
}

function copyLessonCompounding(value: LessonCompounding | null): LessonCompounding | null {
  if (!value) return null;
  return {
    ...value,
    oldest_open_lesson: value.oldest_open_lesson ? { ...value.oldest_open_lesson } : null,
    needs_disposition: (value.needs_disposition ?? []).map((row) => ({ ...row })),
    ready_to_fold: value.ready_to_fold.map((row) => ({
      ...row,
      confirmation_ids: [...row.confirmation_ids],
      caveats: row.caveats.map((caveat) => ({ ...caveat })),
    })),
  };
}

function clipLedgerText(text: string, max: number): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max);
  const space = cut.lastIndexOf(' ');
  const head = (space > 40 ? cut.slice(0, space) : cut).replace(/[;,:\s]+$/u, '');
  return `${head}…`;
}

const NEEDS_DISPOSITION_SHOWN = 3;

/**
 * How many lessons are still open after two weeks, in the book's own words.
 * Absent when the ledger did not send the count, or none have sat that long.
 */
export function agingLessonsLine(row: Pick<
  LessonCompounding,
  'open_lessons_older_than_14d' | 'open_lessons_older_than_30d' | 'open_lessons_older_than_14d_prior_week' | 'oldest_open_lesson'
> | null | undefined): string | null {
  const n = row?.open_lessons_older_than_14d;
  if (n === null || n === undefined || n < 1) return null;
  const head = n === 1
    ? '1 lesson is still open after two weeks'
    : `${n} lessons are still open after two weeks`;
  const month = row?.open_lessons_older_than_30d;
  const monthClause = month === 1
    ? ', 1 of them for more than a month'
    : month !== null && month !== undefined && month > 1
      ? `, ${month} of them for more than a month`
      : '';
  const prior = row?.open_lessons_older_than_14d_prior_week;
  const grew = prior !== null && prior !== undefined && n > prior
    ? `, up from ${prior} a week ago`
    : '';
  const oldest = row?.oldest_open_lesson;
  const oldestClause = oldest && oldest.lesson_id > 0
    ? `. The oldest is ${oldest.lesson_id}, open ${oldest.open_days} ${oldest.open_days === 1 ? 'day' : 'days'}`
    : '';
  return `${head}${monthClause}${grew}${oldestClause}.`;
}

/** One lesson that never came back, in its own words. */
export function needsDispositionLine(row: NeedsDispositionLesson): string {
  const days = row.open_days === 1 ? '1 day' : `${row.open_days} days`;
  const lead = clipLedgerText(row.summary, 160);
  const head = `${row.lesson_id} has been open ${days} and never came back.`;
  return lead.length > 0 ? `${head} ${lead}` : head;
}

/** How many of those lessons the book is not quoting. Absent when the list fits. */
export function needsDispositionMoreLine(total: number | null | undefined, shown: number): string | null {
  if (total === null || total === undefined || !Number.isFinite(total)) return null;
  const rest = Math.trunc(total) - shown;
  if (rest < 1) return null;
  return rest === 1
    ? '1 more has also had no second case.'
    : `${rest} more have also had no second case.`;
}

export { NEEDS_DISPOSITION_SHOWN };

/** One calm line: how many times it came back, the lesson's own words, and any caveat. */
export function readyToFoldLine(row: ReadyToFoldLesson): string {
  const times = row.confirmations === 2 ? 'twice' : `${row.confirmations} times`;
  const lead = clipLedgerText(row.summary, 160);
  const head = lead.length > 0
    ? `${row.lesson_id} came back ${times}. ${lead}`
    : `${row.lesson_id} came back ${times}.`;
  if (row.caveats.length === 0) return head;
  const notes = row.caveats.map((caveat) => {
    const text = clipLedgerText(caveat.summary, 120);
    return text.length > 0 ? `${caveat.lesson_id} ${text}` : String(caveat.lesson_id);
  });
  return `${head} Caveat: ${notes.join('; ')}.`;
}

/**
 * "2 repeats need a verdict." Absent when none are waiting.
 * A blank role is not a break. The line stays quiet.
 */
export function repeatsNeedVerdictLine(count: number | null | undefined): string | null {
  if (count === null || count === undefined || !Number.isFinite(count)) return null;
  const n = Math.trunc(count);
  if (n < 1) return null;
  return n === 1 ? '1 repeat needs a verdict.' : `${n} repeats need a verdict.`;
}

/** "Came back 3 times." Absent when this lesson was not cited again. */
export function cameBackLine(times: number | null | undefined): string | null {
  if (times === null || times === undefined || !Number.isFinite(times)) return null;
  const n = Math.trunc(times);
  if (n < 1) return null;
  return n === 1 ? 'Came back 1 time.' : `Came back ${n} times.`;
}

/** "Earnings gap structure came back 3 times." */
export function ruleNotTakingLead(thesisName: string, cameBack: number): string {
  const name = thesisName.trim() || 'This rule';
  const n = Math.trunc(cameBack);
  const times = n === 1 ? '1 time' : `${n} times`;
  return `${name} came back ${times}.`;
}

/** "Nov 11" in UTC. Null when the timestamp is missing or not a date. */
export function ruleFixDay(value: string | null | undefined): string | null {
  const ms = stampMs(value);
  if (ms === null) return null;
  const date = new Date(ms);
  return `${ONTOLOGY_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

/**
 * One parchment sentence for a rules-not-taking chain.
 * Uses the thesis name, the shipped day, the fix reference, and the lesson
 * that came back. Does not invent a date, a reference, or a lesson id.
 */
function taughtTimes(cameBack: number): string {
  const n = Number.isFinite(cameBack) ? Math.trunc(cameBack) : 0;
  return n === 1 ? '1 time' : `${n} times`;
}

function brokeTimes(violations: number): string {
  return violations === 1 ? 'once' : `${violations} times`;
}

export function ruleNotTakingStatusLine(
  row: {
    status?: string | null;
    fix_ref?: string | null;
    shipped_at?: string | null;
    came_back: number;
    violations?: number | null;
    rule_costs?: number | null;
    failed_lesson_id?: number | null;
  },
  thesisName: string,
): string {
  const name = thesisName.trim();
  const times = taughtTimes(row.came_back);
  const violations = typeof row.violations === 'number' && Number.isFinite(row.violations)
    ? Math.trunc(row.violations)
    : 0;
  const status = row.status === 'fix_shipped_watching' || row.status === 'fix_failed'
    || row.status === 'holding' || row.status === 'refining' || row.status === 'costing'
    ? row.status
    : 'not_taking';
  if (status === 'costing') {
    const costs = typeof row.rule_costs === 'number' && Number.isFinite(row.rule_costs)
      ? Math.trunc(row.rule_costs)
      : 0;
    const lead = name ? `${name} came back ${times}.` : `Came back ${times}.`;
    if (costs > 0) {
      const followed = costs === 1 ? 'once' : `${costs} times`;
      return `${lead} The rule was followed ${followed}, and those passes left winners behind.`;
    }
    return `${lead} The rule was followed, and those passes left winners behind.`;
  }
  if (status === 'holding') {
    const lead = name ? `${name} came back ${times}.` : `Came back ${times}.`;
    return violations > 0
      ? `${lead} It broke the rule ${brokeTimes(violations)}, and the later checks say the rule stood.`
      : `${lead} The later checks say the rule stood.`;
  }
  if (status === 'refining') {
    return name
      ? `${name} came back ${times}. The later lessons narrow the rule.`
      : `Came back ${times}. The later lessons narrow the rule.`;
  }
  if (status === 'not_taking') {
    if (violations > 0) {
      return name
        ? `Still not taking: ${name}, taught ${times}. The rule was broken ${brokeTimes(violations)}. No fix yet.`
        : `Still not taking: taught ${times}. The rule was broken ${brokeTimes(violations)}. No fix yet.`;
    }
    return name
      ? `Still not taking: ${name}, taught ${times}, no fix yet.`
      : `Still not taking: taught ${times}, no fix yet.`;
  }
  const subject = name || 'This';
  const day = ruleFixDay(row.shipped_at);
  const ref = row.fix_ref?.trim() ?? '';
  const when = [day, ref ? `(${ref})` : ''].filter(Boolean).join(' ');
  const shipped = when ? `${subject} fix shipped ${when}` : `${subject} fix shipped`;
  if (status === 'fix_failed') {
    const id = row.failed_lesson_id;
    if (typeof id === 'number' && Number.isFinite(id) && id > 0) {
      return `${shipped}. Lesson ${Math.trunc(id)} broke the rule after.`;
    }
    return `${shipped}. It broke the rule after.`;
  }
  return `${shipped}, watching: no repeat since.`;
}

export function cameBackCounts(rows: readonly LessonCameBack[] | null | undefined): Map<number, number> {
  const map = new Map<number, number>();
  for (const row of rows ?? []) {
    if (!Number.isFinite(row.lesson_id) || !Number.isFinite(row.came_back)) continue;
    const n = Math.trunc(row.came_back);
    if (n >= 1) map.set(row.lesson_id, n);
  }
  return map;
}

/**
 * One parchment sentence when a research id sequence is behind max(id).
 * Absent when both are caught up, or the column was not on the row.
 * Does not invent a count and does not change `/api/health` ok.
 */
export function researchIdSequenceLine(row: ResearchIdSequences | null): string | null {
  if (!row) return null;
  const lessons = row.research_lessons?.lagging === true;
  const cycles = row.research_cycles?.lagging === true;
  if (lessons && cycles) return 'The research lesson and cycle id sequences are behind the newest rows.';
  if (lessons) return 'The research lesson id sequence is behind the newest row.';
  if (cycles) return 'The research cycle id sequence is behind the newest row.';
  return null;
}

const ONTOLOGY_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function stampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  let text = value.trim();
  if (!text.includes('T')) text = text.replace(' ', 'T');
  text = text.replace(/([+-]\d{2})$/, '$1:00').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Ledger date, UTC. Null when the timestamp is missing or not a date. */
export function ontologyFreshnessDay(value: string | null): string | null {
  if (!value) return null;
  let text = value.trim();
  if (!text.includes('T')) text = text.replace(' ', 'T');
  // Postgres prints a short offset (`+00`). Date.parse wants `+00:00`.
  text = text.replace(/([+-]\d{2})$/, '$1:00').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) return null;
  const date = new Date(parsed);
  return `${date.getUTCDate()} ${ONTOLOGY_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * Why the ontology grind is quiet. The count is enough for the public desk.
 * Tickers stay on the service-role read of the same row.
 */
export function ontologyGrindLine(row: OntologyFreshness): string {
  if (row.sector_gaps?.line) return row.sector_gaps.line;
  const n = row.sector_gaps?.n;
  if (typeof n === 'number' && n > 0) {
    if (n === 1) {
      return 'Ontology grind is starved: 1 earnings name has no sector. Fill it from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.';
    }
    return `Ontology grind is starved: ${n} earnings names have no sector. Fill them from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.`;
  }
  if (row.learning_loop_reason === 'no_new_keys') {
    return 'Ontology grind is starved: the last pass proposed nothing new, and every recent earnings name already has a sector. Notes are still arriving.';
  }
  return 'Ontology has gone more than 72 hours without a new candidate, and notes are still arriving.';
}

/** Public /api/health keeps the sector-gap count and drops the ticker list. */
export function publishOntologyFreshness(row: OntologyFreshness): OntologyFreshness {
  if (!row.sector_gaps || !Object.prototype.hasOwnProperty.call(row.sector_gaps, 'symbols')) {
    return { ...row };
  }
  const { symbols: _symbols, ...gaps } = row.sector_gaps;
  return { ...row, sector_gaps: gaps };
}

/**
 * One parchment sentence from `v_ledger_watchdog.ontology_freshness`.
 * Absent when the column was not on the row. Does not invent a count.
 */
export function ontologyFreshnessLine(row: OntologyFreshness | null): string | null {
  if (!row) return null;
  if (row.sector_gaps?.line) return row.sector_gaps.line;
  if ('last_run_at' in row || 'proposed' in row) {
    if (row.lagging) {
      const newest = stampMs(row.newest_evidence_at);
      const through = stampMs(row.evidence_through);
      const unreviewed = newest !== null && (through === null || through < newest);
      if (!row.last_run_at) return 'The ontology proposer has not run.';
      if (unreviewed) return 'The ontology proposer has not reviewed the newest notes.';
      return 'The ontology proposer has not run recently.';
    }
    if (row.learning_loop) return ontologyGrindLine(row);
    if (row.proposed === 0) return 'The ontology proposer ran, and nothing new qualified.';
    if (typeof row.proposed === 'number' && row.proposed > 0) {
      const word = row.proposed === 1 ? 'candidate' : 'candidates';
      return `The ontology proposer ran and recorded ${row.proposed} ${word}.`;
    }
  }
  if (row.lagging) {
    const hours = row.lag_hours;
    if (hours !== null && hours > 36) {
      const rounded = Math.round(hours);
      const unit = rounded === 1 ? 'hour' : 'hours';
      return `Ontology candidates are ${rounded} ${unit} behind the newest bookmark or lesson.`;
    }
    return 'Ontology candidates are more than 36 hours behind the newest bookmark or lesson.';
  }
  if (row.learning_loop) return ontologyGrindLine(row);
  const day = ontologyFreshnessDay(row.last_first_seen_at);
  if (row.starved || row.created_7d === 0) {
    return day
      ? `Ontology last recorded a candidate on ${day}.`
      : 'Ontology has not recorded a candidate.';
  }
  const word = row.created_7d === 1 ? 'candidate' : 'candidates';
  return `Ontology recorded ${row.created_7d} ${word} in the last 7 days.`;
}

export type LedgerWatchdog = {
  available: boolean;
  checked_at: string | null;
  invalidation_breaches: number;
  breaches_actionable: number;
  breaches_review_at_open: number;
  lots_missing_invalidation: number;
  integrity_issues: number;
  integrity_errors: number;
  integrity: Record<string, number>;
  open_lots: number;
  exposure_over_budget: number;
  exposure: ExposureUsage[];
  /**
   * Closed lots still missing feedback. Quantanamo counts equity clips past
   * one NYSE session with no episode-id lesson, belief, or disposition.
   * Oddsborne and bandit stay on a later thesis row.
   */
  learning_gaps: LearningGapCounts;
  /** Lot ids behind `learning_gaps`, capped in the view. Book rows match these. */
  learning_gap_lots: LearningGapLot[];
  /** Enter/skip rows with no market, side, or price. Sibling of `learning_gaps`. */
  unscoreable_decisions: UnscoreableDecisionCounts;
  /** Actionable breaches past the next check or the 15-minute window. */
  breaches_escalated: number;
  escalated: EscalatedBreach[];
  /** Open equity lots with no current implied-move row. Does not change `ok` on /api/health. */
  equity_implied_move_gaps: number;
  /**
   * Queued strategy tests at least 7 days old, or past their window.
   * Null when the watchdog row has no `stale_queued_tests` column.
   * Does not change `ok` on /api/health.
   */
  stale_queued_tests: StaleQueuedTests | null;
  /**
   * Open lessons whose text names a preregistered test and whose test_id is still null.
   * Null when the column is absent. Does not change `ok` on /api/health.
   */
  unlinked_named_lessons: number | null;
  /**
   * Ontology candidate freshness: first seen, last seen, lag against the newest
   * bookmark or lesson, pending, and whether that first-seen is older than 7 days.
   * `lagging` is the stall flag (last_seen_at more than 36 hours behind).
   * Null when the column is absent. Does not change `ok` on /api/health.
   */
  ontology_freshness: OntologyFreshness | null;
  /**
   * Plain sentences for queued tests that have waited at least five trading days.
   * Retired stewards are already left out. Null when the column is absent.
   * Does not change `ok` on /api/health. Heartbeat returns the same list.
   */
  learning_stalls: string[] | null;
  /**
   * Identity last_value versus max(id) on research_cycles and research_lessons.
   * Null when the column is absent. Does not change `ok` on /api/health.
   */
  research_id_sequences: ResearchIdSequences | null;
  /**
   * Incorporated lessons re-taught at least twice. Null when the column is absent.
   * Does not change `ok` on /api/health.
   */
  rules_not_taking: RuleNotTaking[] | null;
  /**
   * Repeats in those chains whose role was left blank. Null when the column
   * is absent. Not a break. Does not change `ok` on /api/health.
   */
  unclassified_repeats: number | null;
  /**
   * How many times each lesson was cited again. Null when the column is absent.
   * Does not change `ok` on /api/health.
   */
  lesson_came_back: LessonCameBack[] | null;
  /**
   * No earnings_sheet row for the latest entry session. Null when the column
   * is absent. Does not change `ok` on /api/health.
   */
  earnings_sheet_stale: EarningsSheetStale | null;
  /**
   * Buys in the last 7 days that reversed a recent pass with no new fact.
   * Null when the column is absent. Does not change `ok` on /api/health.
   */
  unnamed_pass_reversals: UnnamedPassReversals | null;
  /**
   * Lessons written versus playbook rules written, and open lessons that
   * came back at least twice. Null when the column is absent. Does not
   * change `ok` on /api/health.
   */
  lesson_compounding: LessonCompounding | null;
  /**
   * Equity clips closed in 14 days and whether each one has an episode-id
   * lesson, belief, or is still missing after one trading day.
   * Null when the column is absent. Does not change `ok` on /api/health.
   */
  closed_clip_feedback: ClosedClipFeedback | null;
  /**
   * Open lessons whose test resolved and that still need a disposition.
   * Null when the column is absent. Does not change `ok` on /api/health.
   * `learning_gaps` keeps its steward counts. The past-grace count is also
   * `learning_gaps.resolved_test_undisposed` on the ledger row.
   */
  resolved_test_undisposed: ResolvedTestUndisposed | null;
  /**
   * Survived tests with no citing belief and no disposition.
   * Null when the column is absent. Does not change `ok` on /api/health.
   * `learning_gaps.survived_test_unbound` on the ledger row is the same count.
   */
  survived_test_unbound: SurvivedTestUnbound | null;
  breaches: WatchdogLot[];
  missing: WatchdogLot[];
  issues: WatchdogIssue[];
};

export function emptyLedgerWatchdog(): LedgerWatchdog {
  return {
    available: false,
    checked_at: null,
    invalidation_breaches: 0,
    breaches_actionable: 0,
    breaches_review_at_open: 0,
    lots_missing_invalidation: 0,
    integrity_issues: 0,
    integrity_errors: 0,
    integrity: {},
    open_lots: 0,
    exposure_over_budget: 0,
    exposure: [],
    learning_gaps: { ...EMPTY_LEARNING_GAPS },
    learning_gap_lots: [],
    unscoreable_decisions: { ...EMPTY_UNSCOREABLE_DECISIONS },
    breaches_escalated: 0,
    escalated: [],
    equity_implied_move_gaps: 0,
    stale_queued_tests: null,
    unlinked_named_lessons: null,
    ontology_freshness: null,
    learning_stalls: null,
    research_id_sequences: null,
    rules_not_taking: null,
    unclassified_repeats: null,
    lesson_came_back: null,
    earnings_sheet_stale: null,
    unnamed_pass_reversals: null,
    lesson_compounding: null,
    closed_clip_feedback: null,
    resolved_test_undisposed: null,
    survived_test_unbound: null,
    breaches: [],
    missing: [],
    issues: [],
  };
}

/** Book holding id for a learning-gap lot. Open equity rows use a different id, so they never match. */
export function learningGapHoldingId(lotTable: string, lotId: string): string | null {
  const id = lotId.trim();
  if (!id) return null;
  if (lotTable === 'pm_positions') return `pm:${id}`;
  if (lotTable === 'meme_positions') return `meme:${id}`;
  if (lotTable === 'position_episodes') return `eq-closed:${id}`;
  return null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record).filter((row): row is Record<string, unknown> => row !== null) : [];
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function count(value: unknown): number {
  const parsed = num(value);
  return parsed !== null && parsed >= 0 ? Math.trunc(parsed) : 0;
}

/** A present number, or null when the column did not say. Never turns a blank into zero. */
function optionalCount(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = num(value);
  return parsed !== null && parsed >= 0 ? Math.trunc(parsed) : null;
}

function str(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  return null;
}

/** The view's mark_session for an equity lot, else derived from mark_at. 24/7 books have none. */
function markSession(lotTable: string | null, named: string | null, markAt: string | null): EquityMarkSession | null {
  if (lotTable !== 'position_episodes') return null;
  if (named && isEquityMarkSession(named)) return named;
  return markAt ? usEquityMarkSession(Date.parse(markAt)) : null;
}

function flag(value: unknown): boolean {
  return value === true || value === 'true' || value === 't' || value === 'yes';
}

function minutes(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = num(value);
  return parsed !== null && parsed >= 0 ? Math.trunc(parsed) : null;
}

function escalationOf(value: unknown): 'next_check' | 'window' | null {
  const named = str(value);
  return named === 'next_check' || named === 'window' ? named : null;
}

/** Age in plain words: 14 → `14m`, 120 → `2h`, 171 → `2h 51m`. */
export function breachAgeLabel(minutesValue: number): string | null {
  if (!Number.isFinite(minutesValue) || minutesValue < 0) return null;
  const whole = Math.trunc(minutesValue);
  if (whole < 60) return `${whole}m`;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** Desk line. No price and no P/L. */
export function escalatedBreachSentence(instrument: string, ageMinutes: number): string | null {
  const label = breachAgeLabel(ageMinutes);
  const name = instrument.trim();
  if (!name || !label) return null;
  return `${name} has been under its exit line for ${label} — sell now`;
}

export function breachAgeMinutes(firstSeenAt: string, asOf: string): number | null {
  const age = Date.parse(asOf) - Date.parse(firstSeenAt);
  if (!Number.isFinite(age) || age < 0) return null;
  return Math.floor(age / 60_000);
}

/** Same rule as public.breach_escalation_state. A missing first print is not escalated. */
export function breachEscalationState(
  checks: number,
  firstSeenAt: string | null,
  asOf: string | null,
): { escalated: boolean; escalation: 'next_check' | 'window' | null } {
  if (!firstSeenAt || !asOf) return { escalated: false, escalation: null };
  const age = Date.parse(asOf) - Date.parse(firstSeenAt);
  if (!Number.isFinite(age)) return { escalated: false, escalation: null };
  if (checks >= 2) return { escalated: true, escalation: 'next_check' };
  if (age >= BREACH_ESCALATION_WINDOW_MS) return { escalated: true, escalation: 'window' };
  return { escalated: false, escalation: null };
}

/** True when the exit line is at or below the new blended cost. */
export function lineAtOrBelowBlended(line: number | null, cost: number | null): boolean {
  return line !== null && cost !== null && Number.isFinite(line) && Number.isFinite(cost) && cost > 0 && line <= cost;
}

/** An add flags when the line is at or below cost, unless the trade recorded a scratch. A first buy does not. */
export function addFlagsLineVsCost(input: {
  line: number | null;
  blended: number | null;
  isAdd: boolean;
  acceptedScratch: boolean;
}): boolean {
  return input.isAdd && !input.acceptedScratch && lineAtOrBelowBlended(input.line, input.blended);
}

/**
 * Walk real prints in time order. A null price is skipped. Equities count only in the regular
 * session. Check 1 is the first print under the line. Check 2, still under, escalates.
 */
export function replayActionableBreachChecks(input: {
  line: number;
  marks: BreachPrint[];
  equity?: boolean;
  asOf?: string | null;
  instrument?: string | null;
}): BreachReplay {
  const equity = input.equity !== false;
  const ordered = [...input.marks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const hits: BreachPrint[] = [];
  for (const mark of ordered) {
    if (mark.price === null || !Number.isFinite(mark.price) || !Number.isFinite(Date.parse(mark.at))) continue;
    if (mark.price > input.line) continue;
    if (equity && usEquityMarkSession(Date.parse(mark.at)) !== 'rth') continue;
    hits.push(mark);
  }
  const first = hits[0]?.at ?? null;
  const second = hits[1]?.at ?? null;
  const asOf = input.asOf ?? second ?? first;
  const state = breachEscalationState(hits.length, first, asOf);
  const age = first && asOf ? breachAgeMinutes(first, asOf) : null;
  const sentence = state.escalated && age !== null && input.instrument
    ? escalatedBreachSentence(input.instrument, age)
    : null;
  return {
    checks: hits.length,
    first_seen_at: first,
    second_seen_at: second,
    as_of: asOf,
    breach_age_minutes: age,
    escalated: state.escalated,
    escalation: state.escalation,
    sentence,
  };
}

function lot(row: Record<string, unknown>): WatchdogLot {
  const age = minutes(row.breach_age_minutes);
  const instrument = str(row.instrument) ?? '';
  const escalated = flag(row.escalated);
  return {
    steward: str(row.steward) ?? 'unknown',
    lot_table: str(row.lot_table) ?? '',
    lot_id: str(row.lot_id) ?? '',
    instrument,
    unit: str(row.unit) === 'SOL' ? 'SOL' : 'USD',
    thesis_id: str(row.thesis_id),
    invalidation_price: num(row.invalidation_price),
    mark: num(row.mark),
    mark_at: str(row.mark_at),
    action_hint: str(row.action_hint),
    mark_session: markSession(str(row.lot_table), str(row.mark_session), str(row.mark_at)),
    first_seen_at: str(row.first_seen_at),
    breach_age_minutes: age,
    check_count: count(row.check_count),
    escalated,
    escalation: escalationOf(row.escalation),
    sentence: str(row.sentence) ?? (escalated && age !== null ? escalatedBreachSentence(instrument, age) : null),
  };
}

function issue(row: Record<string, unknown>): WatchdogIssue {
  return {
    check_name: str(row.check_name) ?? 'unknown',
    severity: str(row.severity) ?? 'warn',
    steward: str(row.steward) ?? 'unknown',
    ref_table: str(row.ref_table) ?? '',
    ref_id: str(row.ref_id) ?? '',
    instrument: str(row.instrument),
    detail: str(row.detail) ?? '',
    at: str(row.at),
  };
}

function exposureRows(value: unknown): ExposureUsage[] {
  const bag = record(value);
  if (!bag) return [];
  return EXPOSURE_ORDER.flatMap((steward) => {
    const row = record(bag[steward]);
    if (!row) return [];
    const openRisk = num(row.open_risk);
    const budget = num(row.risk_budget);
    if (openRisk === null || budget === null) return [];
    const headroom = num(row.headroom) ?? budget - openRisk;
    return [{
      steward,
      unit: str(row.unit) === 'SOL' ? 'SOL' : 'USD',
      open_risk: openRisk,
      risk_budget: budget,
      used_share: num(row.used_share),
      headroom,
      over: headroom < 0,
      risk_basis: str(row.risk_basis),
    } satisfies ExposureUsage];
  });
}

/** Map `{ summary, breaches, missing, issues }` rows (any path). */
export function mapLedgerWatchdog(raw: unknown): LedgerWatchdog {
  const bag = record(raw);
  const summary = rows(bag?.summary)[0];
  if (!bag || !summary) return emptyLedgerWatchdog();
  const integrity: Record<string, number> = {};
  const rawIntegrity = record(summary.integrity);
  for (const [key, value] of Object.entries(rawIntegrity ?? {})) integrity[key] = count(value);
  const breachLots = rows(bag.breaches).map(lot);
  return {
    available: true,
    checked_at: str(summary.checked_at),
    invalidation_breaches: count(summary.invalidation_breaches),
    breaches_actionable: count(summary.breaches_actionable),
    breaches_review_at_open: count(summary.breaches_review_at_open),
    lots_missing_invalidation: count(summary.lots_missing_invalidation),
    integrity_issues: count(summary.integrity_issues),
    integrity_errors: count(summary.integrity_errors),
    integrity,
    open_lots: count(summary.open_lots),
    exposure_over_budget: count(summary.exposure_over_budget),
    exposure: exposureRows(summary.exposure),
    ...learningGaps(summary.learning_gaps),
    unscoreable_decisions: stewardCounts(summary.unscoreable_decisions),
    ...escalatedBreaches(summary.breaches_escalated, summary.escalated, breachLots),
    equity_implied_move_gaps: count(summary.equity_implied_move_gaps),
    stale_queued_tests: staleQueuedTests(summary.stale_queued_tests),
    unlinked_named_lessons: summary.unlinked_named_lessons === undefined
      ? null
      : optionalCount(summary.unlinked_named_lessons),
    ontology_freshness: summary.ontology_freshness === undefined
      ? null
      : ontologyFreshness(summary.ontology_freshness),
    learning_stalls: summary.learning_stalls === undefined
      ? null
      : learningStallSentences(summary.learning_stalls),
    research_id_sequences: summary.research_id_sequences === undefined
      ? null
      : researchIdSequences(summary.research_id_sequences),
    rules_not_taking: summary.rules_not_taking === undefined
      ? null
      : rulesNotTaking(summary.rules_not_taking),
    unclassified_repeats: summary.unclassified_repeats === undefined
      ? null
      : optionalCount(summary.unclassified_repeats),
    lesson_came_back: summary.lesson_came_back === undefined
      ? null
      : lessonCameBack(summary.lesson_came_back),
    earnings_sheet_stale: summary.earnings_sheet_stale === undefined
      ? null
      : earningsSheetStale(summary.earnings_sheet_stale),
    unnamed_pass_reversals: summary.unnamed_pass_reversals === undefined
      ? null
      : unnamedPassReversals(summary.unnamed_pass_reversals),
    lesson_compounding: summary.lesson_compounding === undefined
      ? null
      : lessonCompounding(summary.lesson_compounding),
    closed_clip_feedback: summary.closed_clip_feedback === undefined
      ? null
      : closedClipFeedback(summary.closed_clip_feedback),
    resolved_test_undisposed: summary.resolved_test_undisposed === undefined
      ? null
      : resolvedTestUndisposed(summary.resolved_test_undisposed),
    survived_test_unbound: summary.survived_test_unbound === undefined
      ? null
      : survivedTestUnbound(summary.survived_test_unbound),
    breaches: breachLots,
    missing: rows(bag.missing).map(lot),
    issues: rows(bag.issues).map(issue),
  };
}

function escalatedBreaches(
  countValue: unknown,
  listed: unknown,
  breachLots: WatchdogLot[],
): Pick<LedgerWatchdog, 'breaches_escalated' | 'escalated'> {
  const fromSummary: EscalatedBreach[] = [];
  for (const row of rows(listed)) {
    const instrument = str(row.instrument);
    const first = str(row.first_seen_at);
    const age = minutes(row.breach_age_minutes);
    const escalation = escalationOf(row.escalation);
    const lotTable = str(row.lot_table);
    const lotId = str(row.lot_id);
    if (!instrument || !first || age === null || !escalation || !lotTable || !lotId) continue;
    const sentence = str(row.sentence) ?? escalatedBreachSentence(instrument, age);
    if (!sentence) continue;
    fromSummary.push({
      steward: str(row.steward) ?? 'unknown',
      lot_table: lotTable,
      lot_id: lotId,
      instrument,
      first_seen_at: first,
      breach_age_minutes: age,
      escalation,
      sentence,
    });
  }
  const fromLots: EscalatedBreach[] = breachLots.flatMap((row) => {
    if (!row.escalated || !row.first_seen_at || row.breach_age_minutes === null || !row.escalation) return [];
    const sentence = row.sentence ?? escalatedBreachSentence(row.instrument, row.breach_age_minutes);
    if (!sentence) return [];
    return [{
      steward: row.steward,
      lot_table: row.lot_table,
      lot_id: row.lot_id,
      instrument: row.instrument,
      first_seen_at: row.first_seen_at,
      breach_age_minutes: row.breach_age_minutes,
      escalation: row.escalation,
      sentence,
    }];
  });
  const escalated = fromSummary.length > 0 ? fromSummary : fromLots;
  const named = num(countValue);
  return {
    breaches_escalated: named !== null ? count(countValue) : escalated.length,
    escalated,
  };
}

function stewardCounts(value: unknown): UnscoreableDecisionCounts {
  const bag = record(value);
  if (!bag) return { ...EMPTY_UNSCOREABLE_DECISIONS };
  return {
    quantanamo: count(bag.quantanamo),
    oddsborne: count(bag.oddsborne),
    bandit: count(bag.bandit),
  };
}

function learningGaps(value: unknown): Pick<LedgerWatchdog, 'learning_gaps' | 'learning_gap_lots'> {
  const bag = record(value);
  if (!bag) return { learning_gaps: { ...EMPTY_LEARNING_GAPS }, learning_gap_lots: [] };
  const learning_gaps: LearningGapCounts = {
    quantanamo: count(bag.quantanamo),
    oddsborne: count(bag.oddsborne),
    bandit: count(bag.bandit),
  };
  const learning_gap_lots: LearningGapLot[] = [];
  for (const row of rows(bag.lots)) {
    const steward = str(row.steward);
    const lotId = str(row.lot_id);
    const lotTable = str(row.lot_table);
    if (!steward || !lotId || !lotTable) continue;
    if (steward !== 'quantanamo' && steward !== 'oddsborne' && steward !== 'bandit') continue;
    learning_gap_lots.push({ steward, lot_table: lotTable, lot_id: lotId });
  }
  return { learning_gaps, learning_gap_lots };
}

function resolvedTestUndisposed(value: unknown): ResolvedTestUndisposed | null {
  const bag = record(value);
  if (!bag) return null;
  const n = optionalCount(bag.n);
  const past = optionalCount(bag.past_grace);
  const grace = optionalCount(bag.grace_days);
  if (n === null || past === null || grace === null || typeof bag.gap !== 'boolean') return null;
  const lessons: ResolvedTestLesson[] = [];
  for (const row of rows(bag.lessons)) {
    const lessonId = optionalCount(row.lesson_id);
    const testId = optionalCount(row.test_id);
    const status = str(row.test_status);
    if (lessonId === null || lessonId <= 0 || testId === null || testId <= 0 || !status) continue;
    const days = row.days_since_resolved === null || row.days_since_resolved === undefined
      ? null
      : optionalCount(row.days_since_resolved);
    lessons.push({
      lesson_id: lessonId,
      test_id: testId,
      test_status: status,
      failure_reason: str(row.failure_reason),
      days_since_resolved: days,
    });
  }
  return { n, past_grace: past, grace_days: grace, gap: bag.gap, lessons };
}

function survivedTestUnbound(value: unknown): SurvivedTestUnbound | null {
  const bag = record(value);
  if (!bag) return null;
  const n = optionalCount(bag.n);
  if (n === null || typeof bag.gap !== 'boolean') return null;
  const tests: SurvivedTestUnboundRow[] = [];
  for (const row of rows(bag.tests)) {
    const testId = optionalCount(row.test_id);
    if (testId === null || testId <= 0) continue;
    const lessonRaw = row.lesson_id;
    const lessonId = lessonRaw === null || lessonRaw === undefined || lessonRaw === ''
      ? null
      : optionalCount(lessonRaw);
    if (lessonRaw !== null && lessonRaw !== undefined && lessonRaw !== '' && lessonId === null) continue;
    tests.push({
      test_id: testId,
      variant_label: str(row.variant_label),
      lesson_id: lessonId,
      age_hours: row.age_hours === null || row.age_hours === undefined || row.age_hours === ''
        ? null
        : optionalCount(row.age_hours),
      age_days: row.age_days === null || row.age_days === undefined || row.age_days === ''
        ? null
        : optionalCount(row.age_days),
    });
  }
  return { n, gap: bag.gap, tests };
}

function copySurvivedTestUnbound(value: SurvivedTestUnbound | null): SurvivedTestUnbound | null {
  if (!value) return null;
  return {
    n: value.n,
    gap: value.gap,
    tests: value.tests.map((row) => ({ ...row })),
  };
}

function copyResolvedTestUndisposed(value: ResolvedTestUndisposed | null): ResolvedTestUndisposed | null {
  if (!value) return null;
  return {
    n: value.n,
    past_grace: value.past_grace,
    grace_days: value.grace_days,
    gap: value.gap,
    lessons: value.lessons.map((row) => ({ ...row })),
  };
}

function closedClipFeedback(value: unknown): ClosedClipFeedback | null {
  const bag = record(value);
  if (!bag) return null;
  const closed = optionalCount(bag.closed_14d);
  const withLesson = optionalCount(bag.with_lesson);
  const withBelief = optionalCount(bag.with_belief);
  if (closed === null || withLesson === null || withBelief === null) return null;
  const missing: ClosedClipMissing[] = [];
  for (const row of rows(bag.missing_after_1_trading_day)) {
    const symbol = str(row.symbol);
    const closedAt = str(row.closed_at);
    const thesisId = str(row.thesis_id);
    if (!symbol || !closedAt || !thesisId) continue;
    missing.push({ symbol, closed_at: closedAt, thesis_id: thesisId });
  }
  return {
    closed_14d: closed,
    with_lesson: withLesson,
    with_belief: withBelief,
    missing_after_1_trading_day: missing,
  };
}

function staleQueuedTests(value: unknown): StaleQueuedTests | null {
  if (value === undefined) return null;
  const bag = record(value);
  if (!bag) return null;
  const n = optionalCount(bag.n);
  const quantanamo = optionalCount(bag.quantanamo);
  const oddsborne = optionalCount(bag.oddsborne);
  const bandit = optionalCount(bag.bandit);
  const unknown = optionalCount(bag.unknown);
  if (n === null || quantanamo === null || oddsborne === null || bandit === null || unknown === null) {
    return null;
  }
  const theses: StaleQueuedThesis[] = [];
  for (const row of rows(bag.theses)) {
    const thesisId = str(row.thesis_id);
    const counted = optionalCount(row.n);
    if (!thesisId || counted === null) continue;
    theses.push({
      thesis_id: thesisId,
      steward: str(row.steward) ?? 'unknown',
      n: counted,
    });
  }
  return { n, quantanamo, oddsborne, bandit, unknown, theses };
}

const STEWARD_KEYS = ['quantanamo', 'oddsborne', 'bandit'] as const;

/**
 * Actionable health projection. Retired stewards keep their keys (as 0) and
 * drop out of the counts an operator would act on. The source watchdog object
 * is left as the ledger wrote it.
 */
export function quietRetiredWatchdog(
  watchdog: LedgerWatchdog,
  retired: ReadonlySet<string>,
): LedgerWatchdog {
  if (retired.size === 0) return watchdog;
  const gone = (slug: string) => retired.has(slug);
  const learning_gaps = { ...watchdog.learning_gaps };
  const unscoreable_decisions = { ...watchdog.unscoreable_decisions };
  for (const slug of STEWARD_KEYS) {
    if (!gone(slug)) continue;
    learning_gaps[slug] = 0;
    unscoreable_decisions[slug] = 0;
  }
  const breaches = watchdog.breaches.filter((row) => !gone(row.steward));
  const missing = watchdog.missing.filter((row) => !gone(row.steward));
  const issues = watchdog.issues.filter((row) => !gone(row.steward));
  const escalated = watchdog.escalated.filter((row) => !gone(row.steward));
  const exposure = watchdog.exposure.filter((row) => !gone(row.steward));
  const learning_gap_lots = watchdog.learning_gap_lots.filter((row) => !gone(row.steward));
  const droppedBreach = watchdog.breaches.length - breaches.length;
  const droppedActionable = watchdog.breaches.filter((row) => gone(row.steward) && row.action_hint === 'exit_full_lot').length;
  const droppedReview = watchdog.breaches.filter((row) => gone(row.steward) && row.action_hint === 'review_at_open').length;
  const droppedMissing = watchdog.missing.length - missing.length;
  const droppedIssues = watchdog.issues.length - issues.length;
  const droppedErrors = watchdog.issues.filter((row) => gone(row.steward) && row.severity === 'error').length;
  const droppedEscalated = watchdog.escalated.length - escalated.length;
  const integrity = { ...watchdog.integrity };
  for (const row of watchdog.issues) {
    if (!gone(row.steward)) continue;
    const next = (integrity[row.check_name] ?? 0) - 1;
    if (next <= 0) delete integrity[row.check_name];
    else integrity[row.check_name] = next;
  }
  return {
    ...watchdog,
    invalidation_breaches: Math.max(0, watchdog.invalidation_breaches - droppedBreach),
    breaches_actionable: Math.max(0, watchdog.breaches_actionable - droppedActionable),
    breaches_review_at_open: Math.max(0, watchdog.breaches_review_at_open - droppedReview),
    lots_missing_invalidation: Math.max(0, watchdog.lots_missing_invalidation - droppedMissing),
    integrity_issues: Math.max(0, watchdog.integrity_issues - droppedIssues),
    integrity_errors: Math.max(0, watchdog.integrity_errors - droppedErrors),
    integrity,
    exposure_over_budget: watchdog.exposure.length > 0
      ? exposure.filter((row) => row.over).length
      : watchdog.exposure_over_budget,
    exposure,
    learning_gaps,
    learning_gap_lots,
    unscoreable_decisions,
    breaches_escalated: Math.max(0, watchdog.breaches_escalated - droppedEscalated),
    escalated,
    stale_queued_tests: quietStaleTests(watchdog.stale_queued_tests, gone),
    breaches,
    missing,
    issues,
  };
}

function quietStaleTests(
  tests: StaleQueuedTests | null,
  gone: (slug: string) => boolean,
): StaleQueuedTests | null {
  if (!tests) return null;
  let dropped = 0;
  for (const slug of STEWARD_KEYS) {
    if (gone(slug)) dropped += tests[slug];
  }
  for (const row of tests.theses) {
    if (!gone(row.steward)) continue;
    if (row.steward === 'quantanamo' || row.steward === 'oddsborne' || row.steward === 'bandit') continue;
    dropped += row.n;
  }
  return {
    n: Math.max(0, tests.n - dropped),
    quantanamo: gone('quantanamo') ? 0 : tests.quantanamo,
    oddsborne: gone('oddsborne') ? 0 : tests.oddsborne,
    bandit: gone('bandit') ? 0 : tests.bandit,
    unknown: tests.unknown,
    theses: tests.theses.filter((row) => !gone(row.steward)),
  };
}

/** Counts for /api/health and the twice-daily ledger health routine. */
export function watchdogHealthSummary(
  watchdog: LedgerWatchdog | undefined,
  retired?: ReadonlySet<string>,
): {
  watchdog_available: boolean;
  invalidation_breaches: number;
  breaches_actionable: number;
  breaches_review_at_open: number;
  lots_missing_invalidation: number;
  integrity_issues: number;
  integrity_errors: number;
  integrity: Record<string, number>;
  exposure_over_budget: number;
  /** Learning-loop gap. Does not change `ok` on /api/health. */
  learning_gaps: LearningGapCounts;
  /** Decisions that cannot be scored. Does not change `ok` on /api/health. */
  unscoreable_decisions: UnscoreableDecisionCounts;
  /** Sell-now count. Does not change `ok` on /api/health. */
  breaches_escalated: number;
  /** Plain sentences, one per escalated lot. */
  escalated: string[];
  /** Missed implied-move write. Does not change `ok` on /api/health. */
  equity_implied_move_gaps: number;
  /** Stalled queued tests. Null when the column is absent. Does not change `ok`. */
  stale_queued_tests: StaleQueuedTests | null;
  /** Open lessons that name a test and are not linked. Null when the column is absent. Does not change `ok`. */
  unlinked_named_lessons: number | null;
  /** Ontology candidate freshness. Null when the column is absent. Does not change `ok`. */
  ontology_freshness: OntologyFreshness | null;
  /**
   * Learning-loop stalls: queued tests older than about five trading days.
   * Empty when the column is absent. Does not change `ok`.
   */
  learning_stalls: string[];
  /**
   * True when a queued test has stalled, ontology candidates have gone more
   * than 72 hours without a first-seen while notes are still arriving, or
   * lessons are not being folded into the playbook. Does not change `ok`.
   */
  learning_loop_stalled: boolean;
  /**
   * Plain sentence when lessons are arriving and none were folded, a
   * lesson that came back is still open, or lessons older than two weeks
   * are piling up. Null when that compounding stall is off. The ontology
   * grind keeps its own sentences in `learning_stalls`. Does not change `ok`.
   */
  learning_loop_reason: string | null;
  /**
   * Lesson writes versus playbook folds. Null when the column is absent.
   * Does not change `ok`.
   */
  lesson_compounding: LessonCompounding | null;
  /**
   * Equity clip feedback by episode id. Null when the column is absent.
   * Does not change `ok`.
   */
  closed_clip_feedback: ClosedClipFeedback | null;
  /**
   * Lessons still open after their test resolved. Null when the column is absent.
   * Does not change `ok`.
   */
  resolved_test_undisposed: ResolvedTestUndisposed | null;
  /**
   * Survived tests not yet bound. Null when the column is absent.
   * Does not change `ok`.
   */
  survived_test_unbound: SurvivedTestUnbound | null;
  /** Sequence versus max(id). Null when the column is absent. Does not change `ok`. */
  research_id_sequences: ResearchIdSequences | null;
  /** Plain sentence when a sequence lags. Null when both are caught up. Does not change `ok`. */
  research_id_sequence_line: string | null;
  /**
   * Incorporated lessons re-taught at least twice. Empty when the column is absent.
   * Does not change `ok`.
   */
  rules_not_taking: RuleNotTaking[];
  /**
   * Repeats in those chains whose role was left blank. Null when the column
   * is absent. Not a break. Does not change `ok`.
   */
  unclassified_repeats: number | null;
  /**
   * Earnings sheet missing for the latest entry session. Null when the column
   * is absent. Does not change `ok`.
   */
  earnings_sheet_stale: EarningsSheetStale | null;
  /**
   * Buys that reversed a recent pass with no new fact. Null when the column
   * is absent. Does not change `ok`.
   */
  unnamed_pass_reversals: UnnamedPassReversals | null;
} {
  const w = quietRetiredWatchdog(watchdog ?? emptyLedgerWatchdog(), retired ?? new Set());
  const ontology_freshness = w.ontology_freshness
    ? publishOntologyFreshness(w.ontology_freshness)
    : null;
  const learning_stalls = w.learning_stalls ? [...w.learning_stalls] : [];
  // A quiet grind with no sentence is the bug this flag used to ship. Say why.
  if (ontology_freshness?.learning_loop && learning_stalls.length === 0) {
    learning_stalls.push(ontologyGrindLine(ontology_freshness));
  }
  const compounding = copyLessonCompounding(w.lesson_compounding);
  const compoundingStalled = compounding?.stalled === true;
  const resolved = copyResolvedTestUndisposed(w.resolved_test_undisposed);
  const unbound = copySurvivedTestUnbound(w.survived_test_unbound);
  return {
    watchdog_available: w.available,
    invalidation_breaches: w.invalidation_breaches,
    breaches_actionable: w.breaches_actionable,
    breaches_review_at_open: w.breaches_review_at_open,
    lots_missing_invalidation: w.lots_missing_invalidation,
    integrity_issues: w.integrity_issues,
    integrity_errors: w.integrity_errors,
    integrity: w.integrity,
    exposure_over_budget: w.exposure_over_budget,
    learning_gaps: { ...w.learning_gaps },
    unscoreable_decisions: { ...w.unscoreable_decisions },
    breaches_escalated: w.breaches_escalated,
    escalated: w.escalated.map((row) => row.sentence),
    equity_implied_move_gaps: w.equity_implied_move_gaps,
    stale_queued_tests: w.stale_queued_tests
      ? { ...w.stale_queued_tests, theses: w.stale_queued_tests.theses.map((row) => ({ ...row })) }
      : null,
    unlinked_named_lessons: w.unlinked_named_lessons,
    ontology_freshness,
    learning_stalls,
    learning_loop_stalled: learning_stalls.length > 0
      || ontology_freshness?.learning_loop === true
      || compoundingStalled
      || resolved?.gap === true
      || unbound?.gap === true,
    learning_loop_reason: compoundingStalled ? compounding?.reason ?? null : null,
    lesson_compounding: compounding,
    closed_clip_feedback: w.closed_clip_feedback
      ? {
        closed_14d: w.closed_clip_feedback.closed_14d,
        with_lesson: w.closed_clip_feedback.with_lesson,
        with_belief: w.closed_clip_feedback.with_belief,
        missing_after_1_trading_day: w.closed_clip_feedback.missing_after_1_trading_day.map((row) => ({ ...row })),
      }
      : null,
    resolved_test_undisposed: resolved,
    survived_test_unbound: unbound,
    research_id_sequences: w.research_id_sequences
      ? {
        research_cycles: { ...w.research_id_sequences.research_cycles },
        research_lessons: { ...w.research_id_sequences.research_lessons },
      }
      : null,
    research_id_sequence_line: researchIdSequenceLine(w.research_id_sequences),
    unclassified_repeats: w.unclassified_repeats,
    rules_not_taking: (w.rules_not_taking ?? []).map((row) => ({
      lesson_ids: [...row.lesson_ids],
      thesis_id: row.thesis_id,
      summary: row.summary,
      came_back: row.came_back,
      violations: row.violations ?? 0,
      unclassified: row.unclassified ?? 0,
      rule_costs: row.rule_costs ?? 0,
      cost_summaries: [...(row.cost_summaries ?? [])],
      fix_ref: row.fix_ref ?? null,
      shipped_at: row.shipped_at ?? null,
      status: row.status ?? 'not_taking',
      failed_lesson_id: row.failed_lesson_id ?? null,
    })),
    earnings_sheet_stale: w.earnings_sheet_stale
      ? { ...w.earnings_sheet_stale }
      : null,
    unnamed_pass_reversals: w.unnamed_pass_reversals
      ? {
        n: w.unnamed_pass_reversals.n,
        lines: [...w.unnamed_pass_reversals.lines],
        rows: w.unnamed_pass_reversals.rows.map((row) => ({ ...row })),
      }
      : null,
  };
}

function researchIdSequence(value: unknown): ResearchIdSequence | null {
  const bag = record(value);
  if (!bag || typeof bag.lagging !== 'boolean') return null;
  const maxId = bag.max_id === null || bag.max_id === undefined ? null : optionalCount(bag.max_id);
  const last = bag.last_value === null || bag.last_value === undefined ? null : optionalCount(bag.last_value);
  if ((bag.max_id !== null && bag.max_id !== undefined && bag.max_id !== '') && maxId === null) return null;
  if ((bag.last_value !== null && bag.last_value !== undefined && bag.last_value !== '') && last === null) return null;
  return {
    max_id: maxId,
    last_value: last,
    is_called: bag.is_called === true,
    lagging: bag.lagging,
  };
}

function researchIdSequences(value: unknown): ResearchIdSequences | null {
  const bag = record(value);
  if (!bag) return null;
  const cycles = researchIdSequence(bag.research_cycles);
  const lessons = researchIdSequence(bag.research_lessons);
  if (!cycles || !lessons) return null;
  return { research_cycles: cycles, research_lessons: lessons };
}

function jsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function idList(value: unknown): number[] {
  const parsed = jsonValue(value);
  if (!Array.isArray(parsed)) return [];
  const ids: number[] = [];
  for (const item of parsed) {
    const n = optionalCount(item);
    if (n !== null && n > 0) ids.push(n);
  }
  return ids;
}

function stringList(value: unknown): string[] {
  const parsed = jsonValue(value);
  if (!Array.isArray(parsed)) return [];
  const texts: string[] = [];
  for (const item of parsed) {
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (text) texts.push(text);
  }
  return texts;
}

const RULE_NOT_TAKING_STATUS = new Set<RuleNotTakingStatus>([
  'not_taking',
  'holding',
  'refining',
  'costing',
  'fix_shipped_watching',
  'fix_failed',
]);

function ruleStatus(value: unknown): RuleNotTakingStatus | null {
  if (value === undefined || value === null || value === '') return 'not_taking';
  return typeof value === 'string' && RULE_NOT_TAKING_STATUS.has(value as RuleNotTakingStatus)
    ? value as RuleNotTakingStatus
    : null;
}

function rulesNotTaking(value: unknown): RuleNotTaking[] | null {
  const parsed = jsonValue(value);
  if (!Array.isArray(parsed)) return null;
  const out: RuleNotTaking[] = [];
  for (const item of parsed) {
    const bag = record(item);
    if (!bag) continue;
    const thesisId = str(bag.thesis_id);
    const summary = str(bag.summary);
    const cameBack = optionalCount(bag.came_back);
    const lessonIds = idList(bag.lesson_ids);
    const status = ruleStatus(bag.status);
    if (!thesisId || !summary || cameBack === null || lessonIds.length < 3 || !status) continue;
    const failed = optionalCount(bag.failed_lesson_id);
    const violations = bag.violations === undefined || bag.violations === null || bag.violations === ''
      ? 0
      : optionalCount(bag.violations);
    const unclassified = bag.unclassified === undefined || bag.unclassified === null || bag.unclassified === ''
      ? 0
      : optionalCount(bag.unclassified);
    const ruleCosts = bag.rule_costs === undefined || bag.rule_costs === null || bag.rule_costs === ''
      ? 0
      : optionalCount(bag.rule_costs);
    if (violations === null || violations < 0 || unclassified === null || unclassified < 0 || ruleCosts === null || ruleCosts < 0) continue;
    out.push({
      lesson_ids: lessonIds,
      thesis_id: thesisId,
      summary,
      came_back: cameBack,
      violations,
      unclassified,
      rule_costs: ruleCosts,
      cost_summaries: stringList(bag.cost_summaries),
      fix_ref: str(bag.fix_ref),
      shipped_at: str(bag.shipped_at),
      status,
      failed_lesson_id: failed !== null && failed > 0 ? failed : null,
    });
  }
  return out;
}

function lessonCameBack(value: unknown): LessonCameBack[] | null {
  const parsed = jsonValue(value);
  if (!Array.isArray(parsed)) return null;
  const out: LessonCameBack[] = [];
  for (const item of parsed) {
    const bag = record(item);
    if (!bag) continue;
    const lessonId = optionalCount(bag.lesson_id);
    const cameBack = optionalCount(bag.came_back);
    if (lessonId === null || lessonId <= 0 || cameBack === null || cameBack < 1) continue;
    out.push({ lesson_id: lessonId, came_back: cameBack });
  }
  return out;
}

function earningsSheetStale(value: unknown): EarningsSheetStale | null {
  const bag = record(jsonValue(value));
  if (!bag || typeof bag.stale !== 'boolean') return null;
  const missed = bag.sessions_missed;
  return {
    stale: bag.stale,
    last_sheet_at: str(bag.last_sheet_at),
    sessions_missed: missed === null || missed === undefined || missed === ''
      ? null
      : optionalCount(missed),
    latest_entry_session: str(bag.latest_entry_session),
  };
}

function learningStallSentences(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (text) out.push(text);
  }
  return out;
}

function freshnessStamp(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  return str(value);
}

function ontologyFreshness(value: unknown): OntologyFreshness | null {
  const bag = record(value);
  if (!bag || typeof bag.starved !== 'boolean') return null;
  const created = optionalCount(bag.created_7d);
  const pending = optionalCount(bag.pending);
  if (created === null || pending === null) return null;
  const lastFirst = freshnessStamp(bag.last_first_seen_at);
  if (bag.last_first_seen_at !== null && bag.last_first_seen_at !== undefined && bag.last_first_seen_at !== '' && !lastFirst) {
    return null;
  }
  const lagHours = bag.lag_hours === null || bag.lag_hours === undefined || bag.lag_hours === ''
    ? null
    : num(bag.lag_hours);
  if (bag.lag_hours !== null && bag.lag_hours !== undefined && bag.lag_hours !== '' && lagHours === null) {
    return null;
  }
  const freshness: OntologyFreshness = {
    last_first_seen_at: lastFirst,
    last_seen_at: freshnessStamp(bag.last_seen_at),
    newest_evidence_at: freshnessStamp(bag.newest_evidence_at),
    lag_hours: lagHours,
    lagging: bag.lagging === true,
    created_7d: created,
    pending,
    starved: bag.starved,
  };
  if ('last_run_at' in bag) freshness.last_run_at = freshnessStamp(bag.last_run_at);
  if ('evidence_through' in bag) freshness.evidence_through = freshnessStamp(bag.evidence_through);
  if ('considered' in bag) freshness.considered = bag.considered === null ? null : optionalCount(bag.considered);
  if ('proposed' in bag) freshness.proposed = bag.proposed === null ? null : optionalCount(bag.proposed);
  if ('skipped' in bag) freshness.skipped = bag.skipped === null ? null : optionalCount(bag.skipped);
  if ('learning_loop' in bag) freshness.learning_loop = bag.learning_loop === true;
  const gaps = sectorGapSummary(bag.sector_gaps);
  if (gaps) freshness.sector_gaps = gaps;
  if ('learning_loop_reason' in bag) {
    freshness.learning_loop_reason = bag.learning_loop_reason === 'sector_gaps'
      || bag.learning_loop_reason === 'no_new_keys'
      ? bag.learning_loop_reason
      : null;
  }
  return freshness;
}

function sectorGapSummary(value: unknown): SectorGapSummary | null {
  const bag = record(value);
  if (!bag) return null;
  const n = optionalCount(bag.n);
  const windowDays = optionalCount(bag.window_days);
  if (n === null || windowDays === null) return null;
  const gaps: SectorGapSummary = { n, window_days: windowDays };
  if (Array.isArray(bag.symbols)) {
    const symbols: string[] = [];
    for (const item of bag.symbols) {
      if (typeof item !== 'string') continue;
      const text = item.trim();
      if (text) symbols.push(text);
    }
    symbols.sort();
    gaps.symbols = symbols.slice(0, 30);
  }
  if ('oldest_at' in bag) gaps.oldest_at = freshnessStamp(bag.oldest_at);
  if ('oldest_age_hours' in bag) gaps.oldest_age_hours = num(bag.oldest_age_hours);
  if ('line' in bag) gaps.line = str(bag.line);
  return gaps;
}

function wholeAmount(value: number, unit: MoneyUnit): string {
  if (unit === 'SOL') return `${value.toFixed(3)} SOL`;
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

/** Quiet Book line: `risk $654 / $550 budget`. Never colored like P/L. */
export function exposureLine(row: ExposureUsage): string {
  return `risk ${wholeAmount(row.open_risk, row.unit)} / ${wholeAmount(row.risk_budget, row.unit)} budget`;
}

/**
 * An equity lot marked through its line outside the regular session: not an exit. The steward's rule
 * counts regular-session trades only, so it decides at the next open. True when the view says
 * review_at_open, or when the mark's own session is not rth (an equity never exits on a pre / post /
 * closed print, even if an older view called it actionable). Prediction markets and memes trade 24/7.
 */
export function breachDecidesAtOpen(lot: Pick<WatchdogLot, 'lot_table' | 'action_hint' | 'mark_session'>): boolean {
  if (lot.lot_table !== 'position_episodes') return false;
  if (lot.action_hint === 'review_at_open') return true;
  return lot.mark_session !== null && lot.mark_session !== 'rth';
}

/** Plain name for an out-of-session print: `premarket print`, `after-hours print`, `market-closed print`. */
export function sessionPrintText(session: EquityMarkSession | null): string {
  if (session === 'pre') return 'premarket print';
  if (session === 'post') return 'after-hours print';
  if (session === 'closed') return 'market-closed print';
  return 'out-of-session print';
}
