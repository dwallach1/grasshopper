import * as z from 'zod';

/**
 * Columns the shared DeskBundle parse (lib/desk-v2) does not carry yet, read
 * from the same stored snapshot: opened_at, thesis_id, invalidation_note, a
 * session's high and low, high_water_price, line_reason, report_timing, and the
 * letter's stored numbers. Plus the read-only extras fixture (theses,
 * decision_candidates, decision_session_marks). Missing is null, never 0.
 */

const Money = z.union([z.number(), z.string(), z.null()]).optional();
const Text = z.union([z.string(), z.null()]).optional();

const Position = z.object({
  id: Text,
  symbol: Text,
  status: Text,
  opened_at: Text,
  closed_at: Text,
  thesis_id: Text,
  invalidation_note: Text,
  average_cost: Money,
}).passthrough();

const Bar = z.object({ lot_id: Text, session_date: Text, high: Money, low: Money }).passthrough();
const Risk = z.object({ lot_id: Text, high_water_price: Money, line_reason: Text, changed_at: Text }).passthrough();
const Report = z.object({ lot_id: Text, report_date: Text, report_timing: Text }).passthrough();
const LetterNumbers = z.object({
  nav: Money,
  cash: Money,
  hwm: Money,
  open_risk: Money,
  deployed_pct: Money,
  drawdown_pct: Money,
  as_of: Text,
}).passthrough();
const Letter = z.object({ steward: Text, session_date: Text, body: Text, published_at: Text, numbers: LetterNumbers.nullable().optional() }).passthrough();

function feedOf<T extends z.ZodType>(row: T) {
  return z.object({ value: z.array(row).nullable().optional() }).passthrough().optional();
}

const Snapshot = z.object({
  positions: z.array(Position).optional(),
  earnings: z.array(Report).optional(),
  orrery: z.object({
    lot_marks: feedOf(Bar),
    risk_state: feedOf(Risk),
    letters: feedOf(Letter),
  }).passthrough().optional(),
}).passthrough();

const Thesis = z.object({ id: Text, name: Text, falsifier: Text, updated_at: Text }).passthrough();
const Decision = z.object({
  id: Text,
  decision: Text,
  instrument: Text,
  decided_at: Text,
  reason: Text,
  pass_reason: Text,
  book_price: Money,
  counterfactual_pnl: Money,
}).passthrough();
const SessionMark = z.object({ decision_id: Text, sessions: Money, session_date: Text, close: Money }).passthrough();
const Extras = z.object({
  theses: z.array(Thesis).optional(),
  decisions: z.array(Decision).optional(),
  decision_session_marks: z.array(SessionMark).optional(),
}).passthrough();

export type RawPosition = {
  id: string;
  symbol: string;
  status: string | null;
  openedAt: string | null;
  closedAt: string | null;
  thesisId: string | null;
  invalidationNote: string | null;
  averageCost: number | null;
};

export type RawBar = { lotId: string; sessionDate: string; high: number | null; low: number | null };
export type RawRisk = { lotId: string; highWater: number | null; lineReason: string | null; changedAt: string | null };
export type RawReport = { lotId: string; reportDate: string; timing: string | null };
export type RawLetterNumbers = {
  steward: string;
  sessionDate: string;
  body: string | null;
  publishedAt: string | null;
  nav: number | null;
  cash: number | null;
  hwm: number | null;
  openRisk: number | null;
  deployedPct: number | null;
  drawdownPct: number | null;
  asOf: string | null;
};

export type LotSnapshot = {
  positions: RawPosition[];
  bars: RawBar[];
  risk: RawRisk[];
  reports: RawReport[];
  letters: RawLetterNumbers[];
};

export type RawThesis = { id: string; name: string | null; falsifier: string | null; updatedAt: string | null };
export type RawDecision = {
  id: string;
  decision: string | null;
  instrument: string | null;
  decidedAt: string | null;
  reason: string | null;
  passReason: string | null;
  bookPrice: number | null;
  counterfactual: number | null;
};
export type RawSessionMark = { decisionId: string; sessions: number | null; sessionDate: string | null; close: number | null };

export type LotExtras = {
  theses: RawThesis[];
  decisions: RawDecision[];
  sessionMarks: RawSessionMark[];
};

type WireMoney = z.infer<typeof Money>;
type WireText = z.infer<typeof Text>;

export function money(value: WireMoney): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function words(value: WireText): string | null {
  return value === null || value === undefined || value === '' ? null : value;
}

export function parseLotSnapshot(json: string): LotSnapshot {
  const parsed = Snapshot.safeParse(JSON.parse(json));
  if (!parsed.success) return { positions: [], bars: [], risk: [], reports: [], letters: [] };
  const data = parsed.data;
  const positions: RawPosition[] = [];
  for (const row of data.positions ?? []) {
    const id = words(row.id);
    const symbol = words(row.symbol);
    if (id === null || symbol === null) continue;
    positions.push({
      id,
      symbol,
      status: words(row.status),
      openedAt: words(row.opened_at),
      closedAt: words(row.closed_at),
      thesisId: words(row.thesis_id),
      invalidationNote: words(row.invalidation_note),
      averageCost: money(row.average_cost),
    });
  }
  const bars: RawBar[] = [];
  for (const row of data.orrery?.lot_marks?.value ?? []) {
    const lotId = words(row.lot_id);
    const sessionDate = words(row.session_date);
    if (lotId === null || sessionDate === null) continue;
    bars.push({ lotId, sessionDate, high: money(row.high), low: money(row.low) });
  }
  const risk: RawRisk[] = [];
  for (const row of data.orrery?.risk_state?.value ?? []) {
    const lotId = words(row.lot_id);
    if (lotId === null) continue;
    risk.push({ lotId, highWater: money(row.high_water_price), lineReason: words(row.line_reason), changedAt: words(row.changed_at) });
  }
  const reports: RawReport[] = [];
  for (const row of data.earnings ?? []) {
    const lotId = words(row.lot_id);
    const reportDate = words(row.report_date);
    if (lotId === null || reportDate === null) continue;
    reports.push({ lotId, reportDate, timing: words(row.report_timing) });
  }
  const letters: RawLetterNumbers[] = [];
  for (const row of data.orrery?.letters?.value ?? []) {
    const steward = words(row.steward);
    const sessionDate = words(row.session_date);
    if (steward === null || sessionDate === null) continue;
    const numbers = row.numbers ?? null;
    letters.push({
      steward,
      sessionDate,
      body: words(row.body),
      publishedAt: words(row.published_at),
      nav: money(numbers?.nav),
      cash: money(numbers?.cash),
      hwm: money(numbers?.hwm),
      openRisk: money(numbers?.open_risk),
      deployedPct: money(numbers?.deployed_pct),
      drawdownPct: money(numbers?.drawdown_pct),
      asOf: words(numbers?.as_of),
    });
  }
  return { positions, bars, risk, reports, letters };
}

export function parseLotExtras(json: string): LotExtras {
  const parsed = Extras.safeParse(JSON.parse(json));
  if (!parsed.success) return { theses: [], decisions: [], sessionMarks: [] };
  const data = parsed.data;
  const theses: RawThesis[] = [];
  for (const row of data.theses ?? []) {
    const id = words(row.id);
    if (id !== null) theses.push({ id, name: words(row.name), falsifier: words(row.falsifier), updatedAt: words(row.updated_at) });
  }
  const decisions: RawDecision[] = [];
  for (const row of data.decisions ?? []) {
    const id = words(row.id);
    if (id === null) continue;
    decisions.push({
      id,
      decision: words(row.decision),
      instrument: words(row.instrument),
      decidedAt: words(row.decided_at),
      reason: words(row.reason),
      passReason: words(row.pass_reason),
      bookPrice: money(row.book_price),
      counterfactual: money(row.counterfactual_pnl),
    });
  }
  const sessionMarks: RawSessionMark[] = [];
  for (const row of data.decision_session_marks ?? []) {
    const decisionId = words(row.decision_id);
    if (decisionId !== null) {
      sessionMarks.push({ decisionId, sessions: money(row.sessions), sessionDate: words(row.session_date), close: money(row.close) });
    }
  }
  return { theses, decisions, sessionMarks };
}
