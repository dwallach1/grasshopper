import type { DeskBundle } from './parse';
import { openBookLots } from './lots';
import { missing, traced } from './trace';
import { moneyText, pctPoints } from './format';
import type { RuleLamp } from './types';

const DEPLOY_LOW = 60;
const DEPLOY_HIGH = 80;
const DEPLOY_HARD = 90;
const RISK_FRACTION = 0.1;
const LOT_CAP = 8;
const SEAT_CAP = 2;

function latestBook(bundle: DeskBundle) {
  let latest: DeskBundle['bookDaily'][number] | null = null;
  for (const row of bundle.bookDaily) {
    if (row.steward !== 'quantanamo') continue;
    if (latest === null || row.sessionDate > latest.sessionDate) latest = row;
  }
  return latest;
}

export function buildConstitution(bundle: DeskBundle): RuleLamp[] {
  const day = latestBook(bundle);
  const nav = bundle.book?.currentNav ?? day?.nav ?? null;
  const observed = day?.asOf ?? bundle.book?.observedAt ?? null;
  const rowId = day === null ? null : `quantanamo:${day.sessionDate}`;
  const openCount = bundle.book === null || !bundle.positionsPresent ? null : openBookLots(bundle).length;

  const deployed = bundle.bookDailyPresent ? (day?.deployedPct ?? null) : null;
  const deployment: RuleLamp = deployed === null || rowId === null
    ? {
      id: 'deployment',
      label: 'Deployment',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('book_daily_state', 'deployed_pct', 'not_stored'),
    }
    : {
      id: 'deployment',
      label: 'Deployment',
      state: deployed < DEPLOY_LOW || deployed > DEPLOY_HIGH || deployed > DEPLOY_HARD ? 'broken' : 'held',
      detail: `${pctPoints(deployed) ?? 'no signal'} (60–80)`,
      traced: traced(deployed, day?.table ?? 'book_daily_state', rowId, 'deployed_pct', observed, null),
    };

  const openRisk = bundle.bookDailyPresent ? (day?.openRisk ?? null) : null;
  const riskBroken = openRisk !== null && nav !== null && nav > 0 && openRisk > nav * RISK_FRACTION;
  const risk: RuleLamp = openRisk === null || nav === null || nav <= 0 || rowId === null
    ? {
      id: 'risk_budget',
      label: 'Risk budget',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('book_daily_state', 'open_risk', 'not_stored'),
    }
    : {
      id: 'risk_budget',
      label: 'Risk budget',
      state: riskBroken ? 'broken' : 'held',
      detail: `${moneyText(openRisk) ?? 'no signal'} / 10%`,
      traced: traced(openRisk, day?.table ?? 'book_daily_state', rowId, 'open_risk', observed, null),
    };

  const watchdog = bundle.watchdog;
  const lines: RuleLamp = watchdog === null || watchdog.lotsMissingLine === null
    ? {
      id: 'lines',
      label: 'Lines',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('ledger_watchdog', 'lots_missing_invalidation', 'not_stored'),
    }
    : {
      id: 'lines',
      label: 'Lines',
      state: watchdog.lotsMissingLine === 0 ? 'held' : 'broken',
      detail: openCount === null ? `${watchdog.lotsMissingLine} missing` : `${openCount - watchdog.lotsMissingLine}/${openCount}`,
      traced: traced(watchdog.lotsMissingLine, 'ledger_watchdog', watchdog.checkedAt, 'lots_missing_invalidation', watchdog.checkedAt, null),
    };

  const breaches: RuleLamp = watchdog === null || watchdog.breaches === null
    ? {
      id: 'breaches',
      label: 'Breaches',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('ledger_watchdog', 'invalidation_breaches', 'not_stored'),
    }
    : {
      id: 'breaches',
      label: 'Breaches',
      state: watchdog.breaches === 0 ? 'held' : 'broken',
      detail: String(watchdog.breaches),
      traced: traced(watchdog.breaches, 'ledger_watchdog', watchdog.checkedAt, 'invalidation_breaches', watchdog.checkedAt, null),
    };

  const lotCap: RuleLamp = openCount === null
    ? {
      id: 'lot_cap',
      label: 'Lot cap',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('position_episodes', 'status', 'not_stored'),
    }
    : {
      id: 'lot_cap',
      label: 'Lot cap',
      state: openCount > LOT_CAP ? 'broken' : 'held',
      detail: `${openCount}/${LOT_CAP}`,
      traced: traced(openCount, 'position_episodes', 'open', 'status', bundle.book?.observedAt ?? null, bundle.book?.writer ?? null),
    };

  const seats = seatLamp(bundle, openCount);
  const integrity: RuleLamp = watchdog === null || watchdog.integrityErrors === null
    ? {
      id: 'integrity',
      label: 'Integrity',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('ledger_watchdog', 'integrity_errors', 'not_stored'),
    }
    : {
      id: 'integrity',
      label: 'Integrity',
      state: watchdog.integrityErrors === 0 ? 'held' : 'broken',
      detail: watchdog.integrityErrors === 1 ? '1 error' : `${watchdog.integrityErrors} errors`,
      traced: traced(watchdog.integrityErrors, 'ledger_watchdog', watchdog.checkedAt, 'integrity_errors', watchdog.checkedAt, null),
    };

  return [deployment, risk, lines, breaches, lotCap, seats, integrity];
}

function seatLamp(bundle: DeskBundle, openCount: number | null): RuleLamp {
  if (!bundle.riskStatePresent || openCount === null) {
    return {
      id: 'earnings_seats',
      label: 'Earnings seats',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('lot_risk_state', 'is_earnings_hold', 'not_stored'),
    };
  }
  const openIds = new Set(openBookLots(bundle).map((lot) => lot.position.id));
  let seats = 0;
  let unknown = false;
  for (const id of openIds) {
    const row = bundle.riskState.find((item) => item.lotId === id);
    if (row === undefined || row.earningsHold === null) {
      unknown = true;
      continue;
    }
    if (row.earningsHold) seats += 1;
  }
  if (unknown) {
    return {
      id: 'earnings_seats',
      label: 'Earnings seats',
      state: 'no_signal',
      detail: 'no signal',
      traced: missing('lot_risk_state', 'is_earnings_hold', 'not_stored'),
    };
  }
  return {
    id: 'earnings_seats',
    label: 'Earnings seats',
    state: seats > SEAT_CAP ? 'broken' : 'held',
    detail: `${seats}/${SEAT_CAP}`,
    traced: traced(seats, 'lot_risk_state', 'open', 'is_earnings_hold', bundle.book?.observedAt ?? null, null),
  };
}

export function constitutionSummary(lamps: readonly RuleLamp[]): string {
  const broken = lamps.filter((lamp) => lamp.state === 'broken').length;
  if (broken === 1) return '1 rule broken';
  if (broken > 1) return `${broken} rules broken`;
  const held = lamps.filter((lamp) => lamp.state === 'held').length;
  return `rules held ${held}/${lamps.length}`;
}
