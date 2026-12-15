/**
 * Scene model the Orrery engine reads.
 * New ledger feeds are optional. A missing feed is a Signal with state 'missing'.
 */
import type { FieldHue, FieldKind } from '../field-bodies';
import type { BooksStewardSlug } from '../steward-books';

import type { RingPlan } from './placement';
import type { Signal } from './signal';
import type { Vec3 } from './layout';

export type OrrerySteward = BooksStewardSlug;
export type OrreryUnit = 'USD' | 'SOL';

export type LotDailyMark = {
  readonly lotId: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly close: number | null;
  readonly prevClose: number | null;
  readonly dayChangePct: number | null;
  readonly low: number | null;
  readonly source: string;
  readonly fetchedAt: string | null;
};

export type LotIntradayMark = {
  readonly lotId: string;
  readonly symbol: string;
  readonly at: string;
  readonly price: number;
  readonly source: string;
};

export type LotRiskState = {
  readonly lotId: string;
  readonly symbol: string;
  readonly stage: number | null;
  readonly linePrice: number | null;
  readonly lineReason: 'structural' | 'cost' | 'trail' | null;
  readonly changedAt: string | null;
};

export type BookDailyStateRow = {
  readonly steward: OrrerySteward;
  readonly sessionDate: string;
  readonly nav: number | null;
  readonly cash: number | null;
  readonly deployedPct: number | null;
  readonly hwm: number | null;
  readonly drawdownPct: number | null;
  readonly realizedPnlDay: number | null;
  readonly spyClose: number | null;
};

export type NarrationKind = 'observation' | 'hypothesis' | 'decision' | 'mistake' | 'test_result' | 'blocker';

export type AgentNarration = {
  readonly id: string;
  readonly steward: OrrerySteward;
  readonly at: string;
  readonly kind: NarrationKind;
  readonly text: string;
  readonly symbols: readonly string[];
  readonly severity: string | null;
  readonly runId: string | null;
};

export type DecisionAction = 'consider' | 'pass' | 'buy' | 'trim' | 'exit' | 'hold' | 'move_line';

export type DecisionTimelineEvent = {
  readonly id: string;
  readonly steward: OrrerySteward;
  readonly at: string;
  readonly symbol: string;
  readonly action: DecisionAction;
  readonly reason: string | null;
};

export type DailyLetter = {
  readonly steward: OrrerySteward;
  readonly sessionDate: string;
  readonly body: string | null;
  readonly runId: string | null;
};

export type PaperRuleDaily = {
  readonly ruleId: string;
  readonly sessionDate: string;
  readonly signals: number | null;
  readonly paperReturn: number | null;
  readonly cumulativeReturn: number | null;
};

export type DecisionCandidateRow = {
  readonly id: string;
  readonly steward: OrrerySteward;
  readonly venue: 'equity' | 'prediction' | 'meme' | 'crypto';
  readonly decidedAt: string;
  readonly decision: 'enter' | 'skip';
  readonly instrument: string | null;
  readonly reason: string | null;
  /** Normalized pass text. Null when that column is not on the row. */
  readonly passReason: string | null;
  readonly bookPrice: number | null;
  readonly counterfactualPnl: number | null;
  /** Stop used for a notional placement. Null when the candidate has no line. */
  readonly linePrice: number | null;
};

export type DecisionMarkRow = {
  readonly decisionId: string;
  readonly markKind: string;
  readonly horizonSessions: 1 | 5 | 20 | null;
  readonly price: number | null;
  readonly observedAt: string | null;
};

/**
 * Feeds the public bundle does not carry yet.
 * Null means the feed was absent. An empty array means it was present and empty.
 */
export type OrreryExtras = {
  readonly lotDailyMarks: readonly LotDailyMark[] | null;
  readonly lotIntradayMarks: readonly LotIntradayMark[] | null;
  readonly lotRiskState: readonly LotRiskState[] | null;
  readonly bookDailyState: readonly BookDailyStateRow[] | null;
  readonly agentNarration: readonly AgentNarration[] | null;
  readonly decisionTimeline: readonly DecisionTimelineEvent[] | null;
  readonly dailyLetter: readonly DailyLetter[] | null;
  readonly paperRuleDaily: readonly PaperRuleDaily[] | null;
  readonly decisionCandidates: readonly DecisionCandidateRow[] | null;
  readonly decisionMarks: readonly DecisionMarkRow[] | null;
};

export function emptyOrreryExtras(): OrreryExtras {
  return {
    lotDailyMarks: null,
    lotIntradayMarks: null,
    lotRiskState: null,
    bookDailyState: null,
    agentNarration: null,
    decisionTimeline: null,
    dailyLetter: null,
    paperRuleDaily: null,
    decisionCandidates: null,
    decisionMarks: null,
  };
}

export type OrreryFeeds = {
  readonly dailyMarks: boolean;
  readonly intraday: boolean;
  readonly risk: boolean;
  readonly bookDaily: boolean;
  readonly narration: boolean;
  readonly timeline: boolean;
  readonly letter: boolean;
  readonly paperDaily: boolean;
  readonly passes: boolean;
  readonly passMarks: boolean;
};

export type EarningsMoon = {
  readonly reportDate: string | null;
  readonly days: Signal<number>;
  readonly close: Signal<number>;
};

export type IntradayPoint = {
  readonly at: string;
  readonly price: number;
};

export type FillSpark = {
  readonly at: string;
  readonly price: number;
  readonly radius: number;
  readonly angle: number;
};

export type OrreryPlanet = {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly steward: OrrerySteward;
  readonly unit: OrreryUnit;
  readonly angle: number;
  readonly placementRadius: number;
  readonly kind: FieldKind;
  readonly world: Vec3;
  readonly scale: number;
  readonly hue: FieldHue;
  readonly saturation: Signal<number>;
  readonly pulse: Signal<number>;
  readonly rings: Signal<RingPlan>;
  readonly value: number | null;
  readonly pnl: number | null;
  readonly mark: number | null;
  readonly line: number | null;
  readonly entry: number | null;
  readonly heldDays: Signal<number>;
  readonly omega: number | null;
  readonly horizon: 'unmarked' | 'through' | 'pulse' | 'ember' | 'room';
  readonly earnings: EarningsMoon | null;
  readonly earningsFeed: 'missing' | 'stored';
  readonly dayTrack: Signal<readonly IntradayPoint[]>;
  readonly closestApproach: Signal<number>;
  readonly fills: readonly FillSpark[];
  readonly narration: Signal<readonly AgentNarration[]>;
  readonly timeline: Signal<readonly DecisionTimelineEvent[]>;
  readonly why: string;
  readonly sourceTable: string;
  readonly openedAt: string | null;
};

export type MemoryStar = {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly steward: OrrerySteward;
  readonly unit: OrreryUnit;
  readonly point: Vec3;
  readonly brightness: Signal<number>;
  readonly hue: FieldHue;
  readonly pnl: number | null;
  readonly closedAt: string | null;
};

export type PassVerdict = 'save' | 'miss' | 'unscored';

export type PassGhost = {
  readonly id: string;
  readonly symbol: string;
  readonly steward: OrrerySteward;
  readonly angle: number;
  readonly world: Vec3;
  readonly placement: Signal<number>;
  readonly kind: FieldKind | null;
  readonly verdict: PassVerdict;
  readonly reason: Signal<string>;
  readonly later: {
    readonly plus1: Signal<number>;
    readonly plus5: Signal<number>;
    readonly plus20: Signal<number>;
  };
};

export type GhostReport = {
  readonly feed: 'missing' | 'stored';
  readonly ghosts: readonly PassGhost[];
  readonly clipped: number;
  readonly month: {
    readonly saves: number | null;
    readonly misses: number | null;
    readonly unscored: number | null;
    readonly netCounterfactual: number | null;
  };
};

export type OrrerySystem = {
  readonly slug: OrrerySteward;
  readonly name: string;
  readonly unit: OrreryUnit;
  readonly origin: Vec3;
  readonly nav: Signal<number>;
  readonly cashRatio: Signal<number>;
  readonly deployed: Signal<number>;
  readonly dayPnl: Signal<number>;
  readonly breath: Signal<number>;
  readonly returnSinceStart: Signal<number>;
  readonly maxDrawdown: Signal<number>;
  readonly hitRate: Signal<number>;
  readonly lastActivityAt: string | null;
  readonly star: string;
};

export type NebulaKind = 'hypothesis' | 'running' | 'survivor' | 'killed' | 'retired' | 'paper';

export type NebulaBody = {
  readonly id: string;
  readonly kind: NebulaKind;
  readonly label: string;
  readonly point: Vec3;
  readonly luminosity: Signal<number>;
  readonly death: string | null;
  readonly paperReturn: Signal<number>;
  readonly rings: Signal<number>;
};

export type NebulaFilament = {
  readonly id: string;
  readonly from: Vec3;
  readonly to: Vec3;
};

export type OrreryWorld = {
  readonly generatedAt: string;
  readonly nowMs: number;
  readonly feeds: OrreryFeeds;
  readonly systems: readonly OrrerySystem[];
  readonly planets: readonly OrreryPlanet[];
  readonly memory: readonly MemoryStar[];
  readonly ghosts: GhostReport;
  readonly nebula: readonly NebulaBody[];
  readonly filaments: readonly NebulaFilament[];
  readonly letter: Signal<DailyLetter>;
  readonly clippedPlanets: number;
  readonly clippedMemory: number;
};

export function planetCaption(planet: OrreryPlanet): string {
  if (planet.kind === 'unmarked') return `${planet.symbol} · NO SIGNAL`;
  if (planet.horizon === 'through') return `${planet.symbol} · through the line`;
  if (planet.horizon === 'pulse') return `${planet.symbol} · on the line`;
  if (planet.horizon === 'ember') return `${planet.symbol} · near the line`;
  return planet.symbol;
}

export function systemCaption(system: OrrerySystem): string {
  return system.name;
}
