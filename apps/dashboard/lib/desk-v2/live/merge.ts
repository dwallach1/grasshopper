/**
 * Live v2 feeds from the published desk bundle (the same JSON /api/desk serves).
 *
 * The public bundle is read-only and already carries book_daily_state,
 * benchmark_closes, agent_narration, research_lessons, the decision timeline,
 * daily_letter, theses, strategy_tests and belief_updates. A few columns the
 * Tide and Mind fixtures captured are not in the public bundle (trade_outcomes,
 * strategy_tests.total_return, lesson retire_reason …). Those come from the
 * 2026-12-14 read-only fixture by row id: a stored row does not change because
 * a newer bundle omits a column. Live rows win for every column they publish.
 *
 * No writes. No new grants: nothing here reads a table desk_public_reader
 * cannot already read. Rows mentioning PLTR or Palantir are withheld.
 */

import * as z from 'zod';

/** A JSON value, as JSON.parse returns it. */
export type Json = string | number | boolean | null | Json[] | Row;

/** One stored row (a JSON object). Projected rows may leave a column undefined; JSON.stringify drops it. */
export interface Row {
  [column: string]: Json | undefined;
}

const RESTRICTED = /\bPLTR\b|palantir/i;
const NonEmptyText = z.string().refine((value) => value.trim() !== '');
const RowId = z.union([z.string().min(1), z.number()]);
const Count = z.number();

/** JSON text to a JSON value, null when it does not parse. */
export function parseJson(text: string): Json | null {
  try {
    const value: Json = JSON.parse(text);
    return value;
  } catch {
    return null;
  }
}

export function asRecord(value: Json | undefined): Row | null {
  return value instanceof Object && !Array.isArray(value) ? value : null;
}

function rowsOf(value: Json | undefined): Row[] {
  if (Array.isArray(value)) return value.map(asRecord).filter((row): row is Row => row !== null);
  const wrapped = asRecord(value);
  if (wrapped !== null && Array.isArray(wrapped.value)) return rowsOf(wrapped.value);
  return [];
}

function text(value: Json | undefined): string | null {
  const parsed = NonEmptyText.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function idOf(value: Json | undefined): string | null {
  const parsed = RowId.safeParse(value);
  return parsed.success ? String(parsed.data) : null;
}

function restricted(value: Json | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.some(restricted);
  const nested = asRecord(value);
  if (nested !== null) return isRestrictedRow(nested);
  return RESTRICTED.test(String(value));
}

/** True when any field, at any depth, names the restricted symbol or company. */
export function isRestrictedRow(row: Row): boolean {
  return Object.values(row).some(restricted);
}

function orrery(desk: Row): Row {
  return asRecord(desk.orrery) ?? {};
}

/** Live columns over the stored fixture row. Undefined live columns keep the fixture value. */
function overlay(base: Row | undefined, live: Row): Row {
  const out = { ...base };
  for (const [key, value] of Object.entries(live)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function unionBy(base: readonly Row[], live: readonly Row[], key: (row: Row) => string | null): Row[] {
  const order: string[] = [];
  const merged = new Map<string, Row>();
  for (const row of base) {
    const id = key(row);
    if (id === null) continue;
    if (!merged.has(id)) order.push(id);
    merged.set(id, row);
  }
  for (const row of live) {
    const id = key(row);
    if (id === null) continue;
    if (!merged.has(id)) order.push(id);
    merged.set(id, overlay(merged.get(id), row));
  }
  return order.map((id) => merged.get(id)).filter((row): row is Row => row !== undefined);
}

interface Withheld {
  [table: string]: number;
}

function keep(rows: readonly Row[], table: string, withheld: Withheld): Row[] {
  const out: Row[] = [];
  for (const row of rows) {
    if (isRestrictedRow(row)) withheld[table] = (withheld[table] ?? 0) + 1;
    else out.push(row);
  }
  return out;
}

function mergeWithheld(base: Json | undefined, live: Withheld): Withheld {
  const out: Withheld = {};
  const stored = asRecord(base) ?? {};
  for (const [key, value] of Object.entries(stored)) {
    const count = Count.safeParse(value);
    if (count.success) out[key] = count.data;
  }
  for (const [key, value] of Object.entries(live)) out[key] = Math.max(out[key] ?? 0, value);
  return out;
}

const REALIZED = /Realized\s+(-?\d+(?:\.\d+)?)\s+USD/i;

// ---------- Tide ----------

/** The Tide history document (same shape as components/v2/tide/__fixtures__). */
export function tideHistoryFromDesk(deskValue: Json, base: Row): Row {
  const desk = asRecord(deskValue) ?? {};
  const o = orrery(desk);
  const withheld: Withheld = {};

  const sessions = unionBy(
    rowsOf(base.sessions),
    rowsOf(o.book_daily)
      .filter((row) => row.steward === undefined || row.steward === 'quantanamo')
      .map((row) => ({
        session_date: row.session_date,
        nav: row.nav,
        cash: row.cash,
        deployed_pct: row.deployed_pct,
        hwm: row.hwm,
        drawdown_pct: row.drawdown_pct,
        spy_close: row.spy_close,
        as_of: row.as_of,
        open_lots: rowsOf(row.open_lots).filter((lot) => !isRestrictedRow(lot)),
      })),
    (row) => text(row.session_date),
  ).sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)));

  const firstSpy = rowsOf(base.spy).map((row) => text(row.session_date)).filter((d): d is string => d !== null).sort()[0] ?? null;
  const spyLive = rowsOf(desk.benchmarks)
    .flatMap((row) => {
      const date = text(row.session_date);
      if (row.symbol !== 'SPY' || date === null || (firstSpy !== null && date < firstSpy)) return [];
      return [{ session_date: date, close: row.close }];
    });
  const spy = unionBy(rowsOf(base.spy), spyLive, (row) => text(row.session_date))
    .map((row): Row => ({ fetched_at: null, ...row }))
    .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)));

  const timeline = rowsOf(o.timeline).filter((row) => row.steward === undefined || row.steward === null || row.steward === 'quantanamo');
  const outcomeKey = (row: Row) => (text(row.source_table) ?? 'row') + ':' + (idOf(row.source_id) ?? idOf(row.id) ?? '');
  const liveOutcomes: Row[] = [];
  for (const row of timeline) {
    if (row.kind !== 'exit' || row.ref_table !== 'position_episodes') continue;
    const detail = text(row.detail);
    const match = detail === null ? null : REALIZED.exec(detail);
    const id = idOf(row.ref_id);
    if (id === null) continue;
    liveOutcomes.push({
      id: 'timeline:' + id,
      instrument: row.symbol ?? null,
      opened_at: null,
      closed_at: row.at ?? null,
      realized_pnl: match === null ? null : Number(match[1]),
      source_table: 'position_episodes',
      source_id: id,
    });
  }
  const baseOutcomes = rowsOf(base.outcomes);
  const known = new Set(baseOutcomes.map(outcomeKey));
  const outcomes = keep(
    [...baseOutcomes, ...liveOutcomes.filter((row) => !known.has(outcomeKey(row)))],
    'trade_outcomes',
    withheld,
  );

  const voiceKey = (row: Row) => (text(row.source_table) ?? '') + ':' + (idOf(row.source_id) ?? '');
  const liveVoice: Row[] = [];
  for (const lesson of rowsOf(desk.lessons)) {
    const id = idOf(lesson.id);
    const ts = text(lesson.created_at);
    if (id === null || ts === null) continue;
    liveVoice.push({ id: 'research_lessons:' + id, ts, kind: 'lesson', text: lesson.summary ?? null, symbol: null, source_table: 'research_lessons', source_id: id });
  }
  for (const row of timeline) {
    if (row.ref_table !== 'decision_candidates') continue;
    const id = idOf(row.ref_id);
    const ts = text(row.at);
    if (id === null || ts === null) continue;
    liveVoice.push({ id: 'decision_candidates:' + id, ts, kind: 'decision', text: row.detail ?? null, symbol: row.symbol ?? null, source_table: 'decision_candidates', source_id: id });
  }
  const baseVoice = rowsOf(base.voice);
  const seenVoice = new Set(baseVoice.map(voiceKey));
  const voice = keep(
    [...baseVoice, ...liveVoice.filter((row) => !seenVoice.has(voiceKey(row)))],
    'voice',
    withheld,
  );

  const letters = keep(
    unionBy(
      rowsOf(base.letters),
      rowsOf(o.letters)
        .filter((row) => row.steward === undefined || row.steward === 'quantanamo')
        .map((row) => ({ session_date: row.session_date, body: row.body, published_at: row.published_at })),
      (row) => text(row.session_date),
    ),
    'daily_letter',
    withheld,
  );

  return {
    kind: base.kind ?? 'tide-history',
    generated_at: text(desk.generated_at) ?? base.generated_at,
    source: { mode: 'published desk bundle + stored fixture by row id', account_key: 'agentic-7638', steward: 'quantanamo' },
    tables: base.tables,
    withheld_restricted: mergeWithheld(base.withheld_restricted, withheld),
    sessions: keep(sessions, 'book_daily_state', withheld),
    outcomes,
    spy,
    voice,
    letters,
  };
}

// ---------- Mind ----------

/** The Mind history document (same shape as components/v2/mind/__fixtures__). */
export function mindHistoryFromDesk(deskValue: Json, base: Row): Row {
  const desk = asRecord(deskValue) ?? {};
  const withheld: Withheld = {};
  const byId = (row: Row) => idOf(row.id);
  const theses = keep(unionBy(rowsOf(base.theses), rowsOf(desk.theses).map((row) => ({
    id: row.id, name: row.name, summary: row.summary, status: row.status, confidence: row.confidence,
    falsifier: row.falsifier, updated_at: row.updated_at, created_at: row.created_at,
  })), byId), 'theses', withheld);
  const tests = keep(unionBy(rowsOf(base.tests), rowsOf(desk.tests).map((row) => ({
    id: row.id, variant_label: row.variant_label, status: row.status, failure_reason: row.failure_reason,
  })), byId), 'strategy_tests', withheld);
  const lessons = keep(unionBy(rowsOf(base.lessons), rowsOf(desk.lessons).map((row) => ({
    id: row.id, thesis_id: row.thesis_id, test_id: row.test_id, lesson_type: row.lesson_type, summary: row.summary,
    created_at: row.created_at, retired_at: row.retired_at,
  })), byId), 'research_lessons', withheld);
  const beliefs = keep(unionBy(rowsOf(base.beliefs), rowsOf(desk.beliefs)
    .filter((row) => row.withdrawn !== true)
    .map((row) => ({
      id: row.id, thesis_id: row.thesis_id, prior_confidence: row.prior_confidence, new_confidence: row.new_confidence,
      rationale: row.rationale, observed_at: row.observed_at,
    })), byId), 'belief_updates', withheld);
  return {
    kind: base.kind ?? 'mind',
    generated_at: text(desk.generated_at) ?? base.generated_at,
    source: { mode: 'published desk bundle + stored fixture by row id' },
    theses,
    tests,
    lessons,
    beliefs,
    withheld_restricted: mergeWithheld(base.withheld_restricted, withheld),
  };
}

// ---------- Lot extras ----------

/** Theses, decision_candidates and decision_session_marks for the lot page. */
export function lotExtrasFromDesk(deskValue: Json, base: Row): Row {
  const desk = asRecord(deskValue) ?? {};
  const o = orrery(desk);
  const withheld: Withheld = {};
  const theses = keep(unionBy(rowsOf(base.theses), rowsOf(desk.theses).map((row) => ({
    id: row.id, name: row.name, summary: row.summary, status: row.status, stance: row.stance,
    falsifier: row.falsifier, updated_at: row.updated_at,
  })), (row) => idOf(row.id)), 'theses', withheld);
  const liveDecisions = rowsOf(o.timeline)
    .filter((row) => row.ref_table === 'decision_candidates' && (row.steward === undefined || row.steward === null || row.steward === 'quantanamo'))
    .map((row) => ({
      id: row.ref_id,
      decision: row.action === 'buy' ? 'enter' : row.action,
      instrument: row.symbol,
      decided_at: row.at,
      reason: row.detail,
      pass_reason: row.pass_reason,
      source_table: 'decision_candidates',
      source_id: row.ref_id,
    }));
  const decisions = keep(unionBy(rowsOf(base.decisions), liveDecisions, (row) => idOf(row.id)), 'decision_candidates', withheld);
  const marks = unionBy(
    rowsOf(base.decision_session_marks),
    rowsOf(o.session_marks).map((row) => ({ decision_id: row.decision_id, sessions: row.sessions, session_date: row.session_date, close: row.close, observed_at: row.observed_at })),
    (row) => (idOf(row.decision_id) ?? '') + ':' + (idOf(row.sessions) ?? ''),
  );
  return {
    note: 'Published desk bundle over the 2026-12-14 read-only extras fixture, by row id.',
    generated_at: text(desk.generated_at) ?? base.generated_at,
    theses,
    decisions,
    decision_session_marks: marks,
  };
}
