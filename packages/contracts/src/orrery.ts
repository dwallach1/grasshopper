/**
 * ORRERY data contract (WS1).
 * Every series is a stored value plus where it came from.
 * A missing value is null with missing_reason, never a zero stand-in.
 */

export const RATCHET_STAGES = ['none', 'cost', 'trail', 'half_sold'] as const;
export type RatchetStage = (typeof RATCHET_STAGES)[number];

/** Ring count. none is 0, cost is 1, trail is 2, half_sold is 3. */
export const RATCHET_STAGE_CODE: Record<RatchetStage, 0 | 1 | 2 | 3> = {
  none: 0,
  cost: 1,
  trail: 2,
  half_sold: 3,
};

export const NARRATION_KINDS = [
  'thought', 'decision', 'lesson', 'fill', 'alert',
  'observation', 'hypothesis', 'mistake', 'test_result', 'blocker',
] as const;
export type NarrationKind = (typeof NARRATION_KINDS)[number];

export const TIMELINE_KINDS = ['entry', 'exit', 'pass', 'lesson'] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

/**
 * PostgREST max_rows is 1000. These stay under that cap and are read newest first.
 * A higher limit is cut silently, which dropped older SPY closes.
 */
export const ORRERY_READ_LIMITS = {
  lotMarks: 720,
  riskState: 200,
  riskLog: 200,
  bookDaily: 400,
  narration: 240,
  timeline: 400,
  letters: 60,
  paperRules: 400,
  sessionMarks: 400,
} as const;

export type Provenance<T> = {
  value: T | null;
  source: string | null;
  as_of: string | null;
  missing_reason: string | null;
};

/** Wrap a stored value. Null and undefined become not_stored. A real 0 stays 0. */
export function prove<T>(value: T | null | undefined, source: string, asOf: string | null): Provenance<T> {
  if (value === null || value === undefined) {
    return { value: null, source, as_of: null, missing_reason: 'not_stored' };
  }
  return { value, source, as_of: asOf, missing_reason: null };
}

export function proveRows<T>(
  rows: T[] | null,
  source: string,
  asOf: string | null,
  missingReason: string | null = null,
): Provenance<T[]> {
  if (rows === null) {
    return { value: null, source, as_of: null, missing_reason: missingReason ?? 'not_stored' };
  }
  return { value: rows, source, as_of: rows.length ? asOf : null, missing_reason: null };
}

/** A stored number, or null when the field was absent. Does not turn absence into 0. */
export function storedNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export type LotDayMark = {
  lot_id: string;
  symbol: string;
  session_date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  prev_close: number | null;
  /** Percent points. 1.5 means +1.5%. */
  day_change_pct: number | null;
  distance_to_stop_pct: number | null;
  unrealized_pnl: number | null;
  risk_to_stop: number | null;
  quantity: number | null;
  ratchet_stage: RatchetStage;
  line_price: number | null;
};

export type LotRiskState = {
  lot_id: string;
  symbol: string;
  ratchet_stage: RatchetStage;
  line_price: number | null;
  line_reason: 'structural' | 'cost' | 'trail' | null;
  high_water_price: number | null;
  risk_to_stop_usd: number | null;
  is_earnings_hold: boolean | null;
  seat_index: number | null;
  changed_at: string | null;
};

export type LotRiskChange = {
  lot_id: string;
  session_date: string;
  symbol: string;
  ratchet_stage: RatchetStage;
  line_price: number | null;
  line_reason: 'structural' | 'cost' | 'trail' | null;
  high_water_price: number | null;
};

export type BookDay = {
  steward: string;
  session_date: string;
  nav: number | null;
  cash: number | null;
  deployed_pct: number | null;
  open_risk: number | null;
  hwm: number | null;
  drawdown_pct: number | null;
  open_lots: unknown[] | null;
  realized_pnl_day: number | null;
  spy_close: number | null;
  unit: string;
  as_of: string | null;
};

export type AgentNarrationRow = {
  id: string;
  ts: string;
  steward: string;
  kind: NarrationKind;
  text: string;
  symbol: string | null;
  related_ids: string[];
  refs: Record<string, unknown>;
};

export type DecisionTimelineRow = {
  kind: TimelineKind;
  action: string;
  at: string;
  steward: string | null;
  symbol: string | null;
  detail: string;
  ref_table: string;
  ref_id: string;
  lot_id: string | null;
  pass_reason: string | null;
  horizon_price: number | null;
  horizon_at: string | null;
  mark_1: number | null;
  mark_5: number | null;
  mark_20: number | null;
};

export type DailyLetter = {
  steward: string;
  session_date: string;
  body: string;
  numbers: Record<string, unknown> | null;
  published_at: string | null;
};

export type PaperRuleDay = {
  rule_id: string;
  session_date: string;
  signals_n: number;
  /** Fraction. 0.1 means +10%. Null when no completed round trip was stored. */
  paper_return: number | null;
  cumulative_return: number | null;
  holdout_flag: boolean | null;
};

export type SessionMark = {
  decision_id: string;
  sessions: 1 | 5 | 20;
  session_date: string;
  close: number;
  observed_at: string;
};

export type OrreryBundle = {
  lot_marks: Provenance<LotDayMark[]>;
  risk_state: Provenance<LotRiskState[]>;
  risk_log: Provenance<LotRiskChange[]>;
  book_daily: Provenance<BookDay[]>;
  narration: Provenance<AgentNarrationRow[]>;
  timeline: Provenance<DecisionTimelineRow[]>;
  letters: Provenance<DailyLetter[]>;
  paper_rules: Provenance<PaperRuleDay[]>;
  session_marks: Provenance<SessionMark[]>;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function day(value: unknown): string {
  return text(value).slice(0, 10);
}

function stage(value: unknown): RatchetStage | null {
  return (RATCHET_STAGES as readonly string[]).includes(text(value)) ? text(value) as RatchetStage : null;
}

function positive(value: unknown): number | null {
  const number = storedNumber(value);
  return number != null && number > 0 ? number : null;
}

export function mapLotMark(row: unknown): LotDayMark | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const close = positive(record.close);
  const ratchet = stage(record.ratchet_stage);
  const session = day(record.session_date);
  if (!close || !ratchet || !/^\d{4}-\d{2}-\d{2}$/.test(session) || !text(record.lot_id) || !text(record.symbol)) {
    return null;
  }
  return {
    lot_id: text(record.lot_id),
    symbol: text(record.symbol),
    session_date: session,
    open: positive(record.open),
    high: positive(record.high),
    low: positive(record.low),
    close,
    prev_close: positive(record.prev_close),
    day_change_pct: storedNumber(record.day_change_pct),
    distance_to_stop_pct: storedNumber(record.distance_to_stop_pct),
    unrealized_pnl: storedNumber(record.unrealized_pnl),
    risk_to_stop: storedNumber(record.risk_to_stop),
    quantity: positive(record.quantity),
    ratchet_stage: ratchet,
    line_price: positive(record.line_price),
  };
}

export function mapLotMarks(rows: readonly unknown[] | null): LotDayMark[] | null {
  if (rows === null) return null;
  return rows.map(mapLotMark).filter((row): row is LotDayMark => row !== null);
}

export function mapNarration(rows: readonly unknown[] | null): AgentNarrationRow[] | null {
  if (rows === null) return null;
  const out: AgentNarrationRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const kind = text(record.kind);
    const body = text(record.text);
    if (!(NARRATION_KINDS as readonly string[]).includes(kind) || !body || body.length > 280) continue;
    const related = Array.isArray(record.related_ids) ? record.related_ids.map(text).filter(Boolean) : [];
    const refs = record.refs && typeof record.refs === 'object' && !Array.isArray(record.refs)
      ? record.refs as Record<string, unknown>
      : {};
    out.push({
      id: text(record.id),
      ts: text(record.ts),
      steward: text(record.steward),
      kind: kind as NarrationKind,
      text: body,
      symbol: text(record.symbol) || null,
      related_ids: related,
      refs,
    });
  }
  return out;
}

export function mapTimeline(rows: readonly unknown[] | null): DecisionTimelineRow[] | null {
  if (rows === null) return null;
  const out: DecisionTimelineRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const kind = text(record.kind);
    if (!(TIMELINE_KINDS as readonly string[]).includes(kind) || !text(record.at)) continue;
    const sessions = (key: string) => storedNumber(record[key]);
    out.push({
      kind: kind as TimelineKind,
      action: text(record.action),
      at: text(record.at),
      steward: text(record.steward) || null,
      symbol: text(record.symbol) || null,
      detail: text(record.detail),
      ref_table: text(record.ref_table),
      ref_id: text(record.ref_id),
      lot_id: text(record.lot_id) || null,
      pass_reason: text(record.pass_reason) || null,
      horizon_price: positive(record.horizon_price),
      horizon_at: text(record.horizon_at) || null,
      mark_1: sessions('mark_1'),
      mark_5: sessions('mark_5'),
      mark_20: sessions('mark_20'),
    });
  }
  return out;
}

export function orreryBundle(input: {
  lotMarks: unknown[] | null;
  riskState: unknown[] | null;
  riskLog: unknown[] | null;
  bookDaily: unknown[] | null;
  narration: unknown[] | null;
  timeline: unknown[] | null;
  letters: unknown[] | null;
  paperRules: unknown[] | null;
  sessionMarks: unknown[] | null;
}, missing: Partial<Record<string, string | null>> = {}): OrreryBundle {
  const lotMarks = mapLotMarks(input.lotMarks);
  const narration = mapNarration(input.narration);
  const timeline = mapTimeline(input.timeline);
  return {
    lot_marks: proveRows(lotMarks, 'lot_daily_marks', lotMarks?.[0]?.session_date ?? null, missing.lotMarks),
    risk_state: proveRows(mapRisk(input.riskState), 'lot_risk_state', null, missing.riskState),
    risk_log: proveRows(mapRiskLog(input.riskLog), 'lot_risk_state_log', null, missing.riskLog),
    book_daily: proveRows(mapBook(input.bookDaily), 'book_daily_state', null, missing.bookDaily),
    narration: proveRows(narration, 'agent_narration', narration?.[0]?.ts ?? null, missing.narration),
    timeline: proveRows(timeline, 'v_decision_timeline', timeline?.[0]?.at ?? null, missing.timeline),
    letters: proveRows(mapLetters(input.letters), 'daily_letter', null, missing.letters),
    paper_rules: proveRows(mapPaper(input.paperRules), 'paper_rule_daily', null, missing.paperRules),
    session_marks: proveRows(mapSessions(input.sessionMarks), 'decision_session_marks', null, missing.sessionMarks),
  };
}

function mapRisk(rows: unknown[] | null): LotRiskState[] | null {
  if (rows === null) return null;
  const out: LotRiskState[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const ratchet = stage(record.ratchet_stage);
    if (!ratchet || !text(record.lot_id)) continue;
    const reason = text(record.line_reason);
    out.push({
      lot_id: text(record.lot_id),
      symbol: text(record.symbol),
      ratchet_stage: ratchet,
      line_price: positive(record.line_price),
      line_reason: reason === 'structural' || reason === 'cost' || reason === 'trail' ? reason : null,
      high_water_price: positive(record.high_water_price),
      risk_to_stop_usd: storedNumber(record.risk_to_stop_usd),
      is_earnings_hold: record.is_earnings_hold === true ? true : record.is_earnings_hold === false ? false : null,
      seat_index: storedNumber(record.seat_index),
      changed_at: text(record.changed_at) || null,
    });
  }
  return out;
}

function mapRiskLog(rows: unknown[] | null): LotRiskChange[] | null {
  if (rows === null) return null;
  const out: LotRiskChange[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const ratchet = stage(record.ratchet_stage);
    if (!ratchet || !text(record.lot_id)) continue;
    const reason = text(record.line_reason);
    out.push({
      lot_id: text(record.lot_id),
      session_date: day(record.session_date),
      symbol: text(record.symbol),
      ratchet_stage: ratchet,
      line_price: positive(record.line_price),
      line_reason: reason === 'structural' || reason === 'cost' || reason === 'trail' ? reason : null,
      high_water_price: positive(record.high_water_price),
    });
  }
  return out;
}

function mapBook(rows: unknown[] | null): BookDay[] | null {
  if (rows === null) return null;
  const out: BookDay[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const nav = positive(record.nav);
    if (!nav || !text(record.steward) || !/^\d{4}-\d{2}-\d{2}$/.test(day(record.session_date))) continue;
    out.push({
      steward: text(record.steward),
      session_date: day(record.session_date),
      nav,
      cash: storedNumber(record.cash),
      deployed_pct: storedNumber(record.deployed_pct),
      open_risk: storedNumber(record.open_risk),
      hwm: positive(record.hwm),
      drawdown_pct: storedNumber(record.drawdown_pct),
      open_lots: Array.isArray(record.open_lots) ? record.open_lots : null,
      realized_pnl_day: storedNumber(record.realized_pnl_day),
      spy_close: positive(record.spy_close),
      unit: text(record.unit),
      as_of: text(record.as_of) || null,
    });
  }
  return out;
}

function mapLetters(rows: unknown[] | null): DailyLetter[] | null {
  if (rows === null) return null;
  const out: DailyLetter[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const body = text(record.body);
    if (!body) continue;
    const numbers = record.numbers && typeof record.numbers === 'object' && !Array.isArray(record.numbers)
      ? record.numbers as Record<string, unknown>
      : null;
    out.push({
      steward: text(record.steward),
      session_date: day(record.session_date),
      body,
      numbers,
      published_at: text(record.published_at) || null,
    });
  }
  return out;
}

function mapPaper(rows: unknown[] | null): PaperRuleDay[] | null {
  if (rows === null) return null;
  const out: PaperRuleDay[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const n = storedNumber(record.signals_n);
    if (!text(record.rule_id) || n === null || n < 0) continue;
    out.push({
      rule_id: text(record.rule_id),
      session_date: day(record.session_date),
      signals_n: n,
      paper_return: storedNumber(record.paper_return),
      cumulative_return: storedNumber(record.cumulative_return),
      holdout_flag: record.holdout_flag === true ? true : record.holdout_flag === false ? false : null,
    });
  }
  return out;
}

function mapSessions(rows: unknown[] | null): SessionMark[] | null {
  if (rows === null) return null;
  const out: SessionMark[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const sessions = storedNumber(record.sessions);
    const close = positive(record.close);
    if ((sessions !== 1 && sessions !== 5 && sessions !== 20) || !close || !text(record.decision_id)) continue;
    out.push({
      decision_id: text(record.decision_id),
      sessions,
      session_date: day(record.session_date),
      close,
      observed_at: text(record.observed_at),
    });
  }
  return out;
}
