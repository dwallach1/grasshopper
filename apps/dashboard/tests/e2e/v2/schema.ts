/**
 * Boundary for the trimmed 12/14 desk snapshot.
 * The file is a copy of stored fields, not a second ledger.
 */

import { readFileSync } from 'node:fs';
import { z } from 'zod';

const NameSchema = z.looseObject({
  symbol: z.string(),
  quantity: z.number(),
  average_cost: z.number(),
  mark: z.number(),
  pnl: z.number(),
});

const BookSchema = z.looseObject({
  account_label: z.string(),
  last4: z.string(),
  observed_at: z.string(),
  starting_nav: z.number(),
  current_nav: z.number(),
  day_pnl: z.number(),
  vs_start: z.number(),
  vs_start_note: z.string(),
  names: z.array(NameSchema),
});

const LotMarkSchema = z.looseObject({
  lot_id: z.string(),
  symbol: z.string(),
  session_date: z.string(),
  close: z.number(),
  prev_close: z.number().nullable(),
  distance_to_stop_pct: z.number(),
  quantity: z.number(),
  ratchet_stage: z.string(),
  line_price: z.number(),
});

const HistorySchema = z.looseObject({
  symbol: z.string(),
  session_date: z.string(),
  close: z.number(),
  line_price: z.number().nullable(),
});

const RiskSchema = z.looseObject({
  lot_id: z.string(),
  symbol: z.string(),
  ratchet_stage: z.string(),
  line_price: z.number(),
  line_reason: z.string().nullable(),
  is_earnings_hold: z.boolean().nullable(),
  changed_at: z.string(),
});

const DayLotSchema = z.looseObject({
  symbol: z.string(),
  qty: z.number(),
  line: z.number().nullable(),
  mark: z.number(),
  stage: z.string().nullable(),
});

const DaySchema = z.looseObject({
  session_date: z.string(),
  nav: z.number(),
  deployed_pct: z.number(),
  open_risk: z.number().nullable(),
  hwm: z.number(),
  drawdown_pct: z.number(),
  spy_close: z.number().nullable(),
  open_lots: z.array(DayLotSchema),
});

const PositionSchema = z.looseObject({
  id: z.string(),
  symbol: z.string(),
  status: z.string(),
  quantity: z.number(),
  average_cost: z.number(),
  opened_at: z.string(),
  thesis_id: z.string().nullable(),
  invalidation_price: z.number(),
  invalidation_note: z.string(),
});

const ClosedSchema = z.looseObject({
  symbol: z.string(),
  status: z.string(),
  closed_at: z.string().nullable(),
});

export const DeskFixtureSchema = z.object({
  generated_at: z.string(),
  account: z.looseObject({
    observed_at: z.string(),
    total_value: z.number(),
    account_label: z.string(),
  }),
  book: BookSchema,
  lot_marks: z.object({
    source: z.string(),
    as_of: z.string().nullable(),
    missing_reason: z.string().nullable(),
    rows: z.array(LotMarkSchema),
  }),
  lot_history: z.array(HistorySchema),
  risk_state: z.object({
    source: z.string(),
    as_of: z.string().nullable(),
    missing_reason: z.string().nullable(),
    rows: z.array(RiskSchema),
  }),
  book_daily: z.object({
    source: z.string(),
    as_of: z.string().nullable(),
    missing_reason: z.string().nullable(),
    rows: z.array(DaySchema),
  }),
  watchdog: z.object({
    available: z.boolean(),
    checked_at: z.string(),
    invalidation_breaches: z.number(),
    lots_missing_invalidation: z.number(),
    integrity_errors: z.number(),
    open_lots: z.number(),
  }),
  counts: z.object({
    tests_killed: z.number(),
    tests_survived: z.number(),
    tests_retired: z.number(),
  }),
  scorecard: z.object({
    steward: z.string(),
    trades: z.number(),
    wins: z.number(),
    hit_rate: z.number(),
    expectancy: z.number(),
    skips_would_have_won: z.number(),
    skips_scored: z.number(),
    skip_counterfactual_pnl: z.number(),
  }),
  thoughts: z.array(
    z.object({
      kind: z.string(),
      at: z.string(),
      detail: z.string(),
      ref_table: z.string(),
      ref_id: z.string(),
    }),
  ),
  fills: z.array(
    z.object({
      id: z.string(),
      at: z.string(),
      symbol: z.string(),
      side: z.string(),
      quantity: z.number(),
      price: z.number(),
      status: z.string(),
    }),
  ),
  thesis: z.object({
    id: z.string(),
    name: z.string(),
    summary: z.string(),
    falsifier: z.string(),
    status: z.string(),
  }),
  positions: z.array(PositionSchema),
  closed_lots: z.array(ClosedSchema),
  earnings: z.array(
    z.object({
      symbol: z.string(),
      report_date: z.string().nullable(),
      reported: z.boolean(),
    }),
  ),
  letter: z.object({
    source: z.string(),
    session_date: z.string(),
    body: z.string(),
    published_at: z.string(),
    numbers: z.looseObject({
      nav: z.number(),
      hwm: z.number(),
      cash: z.number(),
      open_risk: z.number(),
      drawdown_pct: z.number(),
    }),
  }),
});

export type DeskFixture = z.infer<typeof DeskFixtureSchema>;

export function loadDeskFixture(): DeskFixture {
  const raw = readFileSync(new URL('./fixtures/desk-2026-12-14.json', import.meta.url), 'utf8');
  return DeskFixtureSchema.parse(JSON.parse(raw));
}
