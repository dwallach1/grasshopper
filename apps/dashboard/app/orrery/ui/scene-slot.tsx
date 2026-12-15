'use client';

import { RATCHET_STAGE_CODE } from '@quantanamo/contracts/orrery';

import type { DeskPayload } from '../../../lib/ledger-types';
import { emptyOrreryExtras, type OrreryExtras } from '../../../lib/orrery';
import type { DecisionAction, NarrationKind, OrrerySteward } from '../../../lib/orrery/types';
import { OrreryScene } from '../scene/OrreryScene';

const NARRATION: readonly NarrationKind[] = [
  'observation', 'hypothesis', 'decision', 'mistake', 'test_result', 'blocker',
];
const ACTIONS: readonly DecisionAction[] = [
  'consider', 'pass', 'buy', 'trim', 'exit', 'hold', 'move_line',
];

export function SceneSlot({
  desk,
  now,
  onSelectLot,
}: {
  desk: DeskPayload;
  now: number | null;
  onSelectLot: (lotId: string) => void;
}) {
  return (
    <div className="orrery-sky" data-scene-slot="orrery">
      <OrreryScene
        desk={desk}
        extras={extrasFromDesk(desk)}
        nowMs={now}
        defaultLevel="system"
        onSelect={(id) => {
          if (id) onSelectLot(id);
        }}
        className="orrery-mount"
      />
    </div>
  );
}

function extrasFromDesk(desk: DeskPayload): OrreryExtras {
  const orrery = desk.orrery;
  if (!orrery) return emptyOrreryExtras();
  const empty = emptyOrreryExtras();
  return {
    ...empty,
    lotDailyMarks: orrery.lot_marks.value === null ? null : orrery.lot_marks.value.map((row) => ({
      lotId: row.lot_id,
      symbol: row.symbol,
      sessionDate: row.session_date,
      close: row.close,
      prevClose: row.prev_close,
      dayChangePct: row.day_change_pct,
      low: row.low,
      source: 'lot_daily_marks',
      fetchedAt: row.session_date,
    })),
    lotRiskState: orrery.risk_state.value === null ? null : orrery.risk_state.value.map((row) => ({
      lotId: row.lot_id,
      symbol: row.symbol,
      stage: RATCHET_STAGE_CODE[row.ratchet_stage],
      linePrice: row.line_price,
      lineReason: row.line_reason,
      changedAt: row.changed_at,
    })),
    bookDailyState: orrery.book_daily.value === null ? null : orrery.book_daily.value.flatMap((row) => {
      const name = stewardOf(row.steward);
      if (!name) return [];
      return [{
        steward: name,
        sessionDate: row.session_date,
        nav: row.nav,
        cash: row.cash,
        deployedPct: row.deployed_pct,
        hwm: row.hwm,
        drawdownPct: row.drawdown_pct,
        realizedPnlDay: row.realized_pnl_day,
        spyClose: row.spy_close,
      }];
    }),
    agentNarration: orrery.narration.value === null ? null : orrery.narration.value.flatMap((row) => {
      const name = stewardOf(row.steward);
      const kind = narrationKind(row.kind);
      if (!name || !kind) return [];
      return [{
        id: row.id,
        steward: name,
        at: row.ts,
        kind,
        text: row.text,
        symbols: row.symbol ? [row.symbol] : [],
        severity: null,
        runId: null,
      }];
    }),
    decisionTimeline: orrery.timeline.value === null ? null : orrery.timeline.value.flatMap((row) => {
      const name = stewardOf(row.steward ?? '');
      const action = actionOf(row.action);
      if (!name || !action || !row.symbol) return [];
      return [{
        id: row.ref_id || row.at,
        steward: name,
        at: row.at,
        symbol: row.symbol,
        action,
        reason: row.pass_reason ?? (row.detail || null),
      }];
    }),
    dailyLetter: orrery.letters.value === null ? null : orrery.letters.value.flatMap((row) => {
      const name = stewardOf(row.steward);
      if (!name) return [];
      return [{
        steward: name,
        sessionDate: row.session_date,
        body: row.body,
        runId: null,
      }];
    }),
  };
}

function stewardOf(value: string): OrrerySteward | null {
  if (value === 'quantanamo' || value === 'oddsborne' || value === 'bandit') return value;
  return null;
}

function narrationKind(value: string): NarrationKind | null {
  for (const kind of NARRATION) {
    if (kind === value) return kind;
  }
  return null;
}

function actionOf(value: string): DecisionAction | null {
  for (const action of ACTIONS) {
    if (action === value) return action;
  }
  return null;
}
