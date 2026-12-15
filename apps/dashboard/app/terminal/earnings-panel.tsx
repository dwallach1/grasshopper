'use client';

import { useMemo } from 'react';

import { NOT_IN_LEDGER } from '../../lib/book-performance';
import type { DeskPayload, EquityEarningsRow } from '../../lib/ledger-types';
import { earningsPrintPassed, impliedMoveFraction } from '../../lib/steward-books';

const GAP_TEXT: Record<string, string> = {
  bars_unavailable: 'The price bars are not in the ledger yet.',
  no_reference_bar: 'The price before the report is not in the ledger yet.',
  no_post_open: 'The open after the report is not in the ledger yet.',
  no_post_close: 'The close after the report is not in the ledger yet.',
};

function gateText(row: EquityEarningsRow): string {
  if (row.score_missing_reason) return GAP_TEXT[row.score_missing_reason] ?? row.score_missing_reason.replace(/[_-]+/g, ' ');
  if (row.reported && row.realized_close_to_close !== null) return 'scored';
  if (!row.reported && impliedMoveFraction(row) !== null) return 'priced';
  if (row.reported) return 'not scored';
  return 'waiting';
}

function moveText(row: EquityEarningsRow): string {
  const implied = impliedMoveFraction(row);
  if (implied === null) return 'Options price not in the ledger.';
  const priced = `Options price about a ${(implied * 100).toFixed(1)}% move.`;
  if (row.realized_close_to_close === null || !Number.isFinite(row.realized_close_to_close)) return priced;
  return `${priced} Moved ${(Math.abs(row.realized_close_to_close) * 100).toFixed(1)}% close to close.`;
}

export function EarningsPanel({ desk, nowMs }: { desk: DeskPayload; nowMs: number }) {
  const rows = useMemo(() => {
    const list = [...(desk.earnings ?? [])];
    return list.sort((a, b) => {
      const aPassed = earningsPrintPassed(a, nowMs) ? 1 : 0;
      const bPassed = earningsPrintPassed(b, nowMs) ? 1 : 0;
      if (aPassed !== bPassed) return aPassed - bPassed;
      return (a.report_date ?? '').localeCompare(b.report_date ?? '') || a.symbol.localeCompare(b.symbol);
    });
  }, [desk.earnings, nowMs]);

  return (
    <div className="research-stage">
      <h1 className="visually-hidden">Earnings</h1>
      <p className="paper-title">Earnings</p>
      <p className="team-lede">Reporters already on the ledger. No score is filled in when the print is missing.</p>
      {!rows.length ? <p className="curve-empty">{NOT_IN_LEDGER}</p> : null}
      <ul className="earn-list">
        {rows.map((row) => {
          const passed = earningsPrintPassed(row, nowMs);
          return (
            <li key={`${row.lot_id}-${row.symbol}`} className="earn-card">
              <header>
                <b>{row.symbol}</b>
                <i>{passed ? 'reported' : 'upcoming'}</i>
              </header>
              <p>{row.report_date ?? 'Date not in ledger'}{row.report_timing ? ` · ${row.report_timing === 'am' ? 'before the open' : 'after the close'}` : ''}</p>
              <p>{moveText(row)}</p>
              <p className="earn-gate">{gateText(row)}{row.line_jumped ? ' · the line jumped' : ''}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
