/**
 * WATERLINE v2 shared contract (WS3).
 * Other workstreams import this file. Add fields if a real ledger column needs
 * a home; do not rename the types or the fields already listed in
 * docs/orrery/UX_BIBLE_V2.md §14.
 *
 * Every number that can reach a pixel is a Traced<T>.
 * value: null means the ledger did not store it. Never substitute 0.
 */

/** Symbols that must never be offered as a trade idea. */
export const FORBIDDEN_TRADE_SYMBOLS = ['PLTR'] as const;

export type ForbiddenTradeSymbol = (typeof FORBIDDEN_TRADE_SYMBOLS)[number];

/**
 * Provenance for one displayed value.
 * source is the ledger table (or the bundle path when the table name is the
 * feed name). row_id is the row's id, or a stable key such as
 * `quantanamo:2026-12-14` when the table has no uuid.
 */
export type Traced<T> = {
  readonly value: T | null;
  readonly source: string | null;
  readonly row_id: string | null;
  readonly field: string | null;
  readonly observed_at: string | null;
  /** Stored writer when the row has one. Null means not stored. */
  readonly writer: string | null;
  readonly missing_reason: string | null;
};

/**
 * Ledger ratchet vocabulary. `cost` is the at-cost stage (doubled hairline).
 * Do not rename to at_cost — lot_daily_marks stores these four strings.
 */
export type RatchetStage = 'none' | 'cost' | 'trail' | 'half_sold';

/**
 * One filament, nearest-to-line first when this object sits in a WaterlineInput.
 *
 * distancePct, prevDistancePct, and costPct are percent points, matching
 * lot_daily_marks.distance_to_stop_pct: 0.62 means 0.62%, not a fraction.
 * Height in WS2: H * log1p(d / 1) / log1p(12), and d >= 12 clamps.
 * A null distance is no signal. It is not zero and it does not sort as nearest.
 *
 * weight is a fraction of NAV (quantity × mark / NAV). Null when NAV or the
 * mark is missing.
 *
 * gateDays is calendar days from the mark's session to an unreported future
 * earnings.report_date. Null means no gate, not zero days.
 *
 * costPct is the same percent-of-price distance, measured at average cost.
 * Negative means cost is under the line.
 *
 * lockedProfit is true only when cost and the line are both stored and cost
 * is under the line. False means "do not draw gold", including when the
 * comparison cannot be made. LotModel.lockedProfit carries the traced null.
 *
 * earningsSeat is true only when lot_risk_state.is_earnings_hold is stored true.
 */
export type WaterlineStrand = {
  readonly symbol: string;
  readonly lotId: string;
  readonly distancePct: number | null;
  readonly prevDistancePct: number | null;
  readonly weight: number | null;
  readonly stage: RatchetStage | null;
  readonly gateDays: number | null;
  readonly earningsSeat: boolean;
  readonly costPct: number | null;
  readonly lockedProfit: boolean;
  readonly provenance: Traced<number>;
};

/** The array WS2's layout() consumes. Slot 0 is nearest the line. */
export type WaterlineInput = readonly WaterlineStrand[];

export type LotModel = {
  readonly symbol: string;
  readonly lotId: string;
  readonly mark: Traced<number>;
  readonly line: Traced<number>;
  /** Live invalidation when risk_state or the position stores a newer line. */
  readonly liveLine: Traced<number>;
  readonly quantity: Traced<number>;
  readonly averageCost: Traced<number>;
  readonly distancePct: Traced<number>;
  readonly prevDistancePct: Traced<number>;
  readonly weight: Traced<number>;
  readonly stage: Traced<RatchetStage>;
  readonly pnl: Traced<number>;
  readonly riskToStop: Traced<number>;
  readonly gateDays: Traced<number>;
  readonly earningsSeat: Traced<boolean>;
  readonly costPct: Traced<number>;
  readonly lockedProfit: Traced<boolean>;
};

export type IslandPriority =
  | 'breach'
  | 'order_working'
  | 'near_line'
  | 'earnings_soon'
  | 'stale'
  | 'rule_broken'
  | 'market';

export type IslandGlyph =
  | 'breach'
  | 'working'
  | 'near'
  | 'earnings'
  | 'stale'
  | 'rule'
  | 'closed'
  | 'open';

export type IslandItem = {
  readonly id: string;
  readonly priority: IslandPriority;
  readonly sentence: string;
  readonly symbol: string | null;
  readonly glyph: IslandGlyph;
  readonly traced: Traced<string>;
};

export type RuleId =
  | 'deployment'
  | 'risk_budget'
  | 'lines'
  | 'breaches'
  | 'lot_cap'
  | 'earnings_seats'
  | 'integrity';

/** held is dim. broken is ember. no_signal is hatched and is never held. */
export type LampState = 'held' | 'broken' | 'no_signal';

export type RuleLamp = {
  readonly id: RuleId;
  readonly label: string;
  readonly state: LampState;
  readonly detail: string;
  readonly traced: Traced<number>;
};

export type SinceEventKind = 'fill' | 'line' | 'thought' | 'letter' | 'routine';

export type SinceEvent = {
  readonly kind: SinceEventKind;
  readonly at: string;
  readonly symbol: string | null;
  readonly text: string;
  readonly traced: Traced<string>;
};

export type SinceSummary = {
  /** Null when the client has no stored last look. The line says so. */
  readonly lastSeenAt: string | null;
  /** One line, at most 60 characters. */
  readonly line: string;
  readonly events: readonly SinceEvent[];
  readonly nothingNew: boolean;
};

/**
 * SPY against the book on a shared date window.
 * When the latest SPY close lags the book, label is "SPY through Dec 11"
 * and both returns end on the common session. Never a silent mix of dates.
 */
export type SpyCompare = {
  readonly label: string;
  readonly aligned: boolean;
  readonly bookFrom: string | null;
  readonly bookTo: string | null;
  readonly spyFrom: string | null;
  readonly spyTo: string | null;
  /** Fraction, not percent points. −0.0566 means −5.66%. */
  readonly bookReturn: Traced<number>;
  readonly spyReturn: Traced<number>;
};

export type DayOne = {
  readonly sinceLabel: string | null;
  readonly sinceAt: string | null;
  readonly nav: Traced<number>;
  readonly vsStart: Traced<number>;
  readonly vsStartPct: Traced<number>;
  /** Signed percent points. −22.65 means −22.65% from the high-water mark. */
  readonly fromPeakPct: Traced<number>;
  readonly peak: Traced<number>;
  readonly peakSession: string | null;
  readonly dayPnl: Traced<number>;
  readonly deployedPct: Traced<number>;
  readonly openRisk: Traced<number>;
  readonly cash: Traced<number>;
  readonly trades: Traced<number>;
  readonly wins: Traced<number>;
  /** Fraction. 0.2571 means 25.71% of closed trades won. */
  readonly hitRate: Traced<number>;
  readonly expectancy: Traced<number>;
  readonly spy: SpyCompare;
};

export type VoiceKind =
  | 'observation'
  | 'hypothesis'
  | 'decision'
  | 'mistake'
  | 'test_passed'
  | 'fill'
  | 'lesson'
  | 'pass'
  | 'entry'
  | 'exit';

export type VoiceGlyph = '◇' | '△' | '○' | '✕' | '✓';

/**
 * One stored sentence. Fills and timeline lessons share this list, ordered by
 * time descending. thought is false for a fill; a lesson is a thought.
 * text is the stored text. The UI may clamp it. It may not rewrite it.
 */
export type VoiceRow = {
  readonly at: string;
  readonly kind: VoiceKind;
  readonly glyph: VoiceGlyph;
  readonly text: string;
  readonly symbol: string | null;
  readonly thought: boolean;
  readonly traced: Traced<string>;
};

export type MarketStatus = 'open' | 'closed' | 'pre_open' | 'holiday' | 'weekend';

export type MarketState = {
  readonly status: MarketStatus;
  readonly sentence: string;
  /** "as of close Mon 1:00 PM PT" or "light age 47m" while the session is open. */
  readonly asOfLabel: string;
  readonly stale: boolean;
  readonly lightAge: string | null;
};

/** Preformatted figures. Null when the traced value is null — never a dash that looks like zero. */
export type HomeFigures = {
  readonly nav: string | null;
  readonly day: string | null;
  readonly vsStart: string | null;
  readonly fromPeak: string | null;
  readonly deployed: string | null;
  readonly openRisk: string | null;
};

export type HomeModel = {
  readonly generatedAt: string | null;
  readonly accountLabel: string | null;
  readonly last4: string | null;
  readonly observedAt: string | null;
  readonly nav: Traced<number>;
  readonly dayPnl: Traced<number>;
  readonly vsStart: Traced<number>;
  readonly fromPeakPct: Traced<number>;
  readonly deployedPct: Traced<number>;
  readonly openRisk: Traced<number>;
  readonly figures: HomeFigures;
  readonly market: MarketState;
  readonly lots: readonly LotModel[];
  readonly waterline: WaterlineInput;
  readonly island: readonly IslandItem[];
  readonly constitution: readonly RuleLamp[];
  readonly since: SinceSummary;
  readonly dayOne: DayOne;
  readonly voice: readonly VoiceRow[];
  readonly letter: Traced<string>;
};

export type HomeOptions = {
  /** Instant the page is read. ISO-8601. Market state and light age use this. */
  readonly now: string;
  /** localStorage last look. Null when this browser has not hidden the page before. */
  readonly lastSeenAt: string | null;
};
