/**
 * One projection for every v2 route, shared by the Next route handler
 * (app/api/desk/v2/[view]) and the public Worker (workers/desk). Input is the
 * published desk JSON text; output is the small JSON each page renders.
 * Pages render the same projection over the 2026-12-14 fixture as their
 * static first paint, labeled origin "snapshot", then swap to origin "live".
 */
import { buildLotPage, type LotPage } from '../../../components/v2/lot/model';
import { parseLotExtras, parseLotSnapshot, type LotExtras, type LotSnapshot } from '../../../components/v2/lot/snapshot';
import { buildLetter, letterDates, type LetterModel } from '../../../components/v2/letter/model';
import { buildMind, parseMindHistory, type MindModel } from '../../../components/v2/mind/model';
import { buildTidePack, parseTideHistory, type TidePack } from '../../../components/v2/tide/model';
import { buildHome } from '../home';
import { parseDeskText, type DeskBundle } from '../parse';
import type { DayOne, HomeModel } from '../types';
import { asRecord, lotExtrasFromDesk, mindHistoryFromDesk, parseJson, tideHistoryFromDesk, type Row } from './merge';

export type V2Origin = 'live' | 'snapshot';
export type V2View = 'home' | 'lot' | 'letter' | 'tide' | 'mind';
export const V2_VIEWS: readonly V2View[] = ['home', 'lot', 'letter', 'tide', 'mind'];

export function isV2View(value: string): value is V2View {
  return V2_VIEWS.some((view) => view === value);
}

/** Which stored fixture a view overlays. Home and letter need none. */
export function basesFor(view: V2View): readonly (keyof V2Bases)[] {
  if (view === 'tide') return ['tide'];
  if (view === 'mind') return ['mind'];
  if (view === 'lot') return ['extras'];
  return [];
}

export type V2Context = {
  readonly steward: string;
  readonly last4: string | null;
  readonly lightAge: string | null;
  readonly marketOpen: boolean;
};

type Stamp = { readonly origin: V2Origin; readonly generatedAt: string | null };

export type HomePayload = Stamp & { readonly home: HomeModel; readonly firstSession: string | null };
export type LotPayload = Stamp & { readonly page: LotPage; readonly context: V2Context };
export type LetterPayload = Stamp & { readonly model: LetterModel; readonly context: V2Context; readonly dates: readonly string[] };
export type TidePayload = Stamp & { readonly pack: TidePack; readonly dayOne: DayOne; readonly last4: string | null };
export type MindPayload = Stamp & { readonly model: MindModel };

/**
 * The 2026-12-14 read-only fixtures, by route. Live rows overlay them by row id
 * (lib/desk-v2/live/merge.ts); snapshot pages render them as stored. Injected so
 * the Worker can read them from its assets instead of bundling ~800 KB of JSON.
 */
export type V2Bases = {
  readonly tide: Row | null;
  readonly mind: Row | null;
  readonly extras: Row | null;
};

export type V2Options = {
  readonly origin: V2Origin;
  readonly bases: V2Bases;
  /** Instant the page is read. Null reads the bundle at its own generated_at (snapshot pages). */
  readonly now?: string | null;
  readonly since?: string | null;
};

export const STEWARD = 'QUANTANAMO';

type Desk = {
  readonly key: string;
  readonly raw: Row;
  readonly bundle: DeskBundle;
  readonly snap: LotSnapshot;
  readonly cache: Map<string, unknown>;
};

/** Two slots: the fixture snapshot and the latest live bundle, so neither evicts the other. */
const memo = new Map<string, Desk>();

function cached<T>(desk: Desk, key: string, make: () => T): T {
  if (!desk.cache.has(key)) desk.cache.set(key, make());
  // SAFETY: the slot was written by make() under this key just above or on an earlier call with the same key.
  return desk.cache.get(key) as T;
}

/** Parse once per published bundle; the Worker isolate and the Next server both reuse it. */
export type OpenDesk = Desk;

export function openDesk(text: string): Desk | null {
  // parseDeskText validates the document before any bundle field is used; raw feeds only the row-id overlays
  const raw = asRecord(parseJson(text) ?? undefined);
  if (raw === null) return null;
  const key = String(raw.generated_at ?? '') + ':' + text.length;
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  const parsed = parseDeskText(text);
  if (!parsed.ok) return null;
  const desk: Desk = { key, raw, bundle: parsed.bundle, snap: parseLotSnapshot(text), cache: new Map() };
  if (memo.size >= 2) {
    const oldest = memo.keys().next().value;
    if (oldest !== undefined) memo.delete(oldest);
  }
  memo.set(key, desk);
  return desk;
}

function nowOf(desk: Desk, options: V2Options): string {
  return options.now ?? desk.bundle.generatedAt ?? desk.bundle.book?.observedAt ?? new Date(0).toISOString();
}

function homeOf(desk: Desk, options: V2Options): HomeModel {
  return buildHome(desk.bundle, { now: nowOf(desk, options), lastSeenAt: options.since ?? null });
}

function contextOf(home: HomeModel): V2Context {
  return { steward: STEWARD, last4: home.last4, lightAge: home.market.lightAge, marketOpen: home.market.status === 'open' };
}

function stamp(desk: Desk, options: V2Options): Stamp {
  return { origin: options.origin, generatedAt: desk.bundle.generatedAt };
}

function extrasOf(desk: Desk, options: V2Options): LotExtras {
  return cached(desk, 'extras:' + options.origin, () => {
    const stored = options.bases.extras ?? {};
    const doc = options.origin === 'live' ? lotExtrasFromDesk(desk.raw, stored) : stored;
    return parseLotExtras(JSON.stringify(doc));
  });
}

export function firstSessionOf(bundle: DeskBundle): string | null {
  return bundle.bookDaily.filter((row) => row.steward === 'quantanamo').map((row) => row.sessionDate).sort()[0] ?? null;
}

export function homePayload(desk: Desk, options: V2Options): HomePayload {
  return { ...stamp(desk, options), home: homeOf(desk, options), firstSession: firstSessionOf(desk.bundle) };
}

export function lotPayload(desk: Desk, symbol: string, options: V2Options): LotPayload | null {
  const page = buildLotPage(desk.bundle, desk.snap, extrasOf(desk, options), symbol);
  if (page === null) return null;
  return { ...stamp(desk, options), page, context: contextOf(homeOf(desk, options)) };
}

export function letterDatesOf(desk: Desk): string[] {
  return letterDates(desk.snap);
}

export function letterPayload(desk: Desk, date: string | null, options: V2Options): LetterPayload | null {
  const dates = letterDatesOf(desk);
  const day = date ?? dates.at(-1) ?? null;
  if (day === null) return null;
  const home = homeOf(desk, options);
  const model = buildLetter(desk.bundle, desk.snap, home, day);
  if (model === null) return null;
  return { ...stamp(desk, options), model, context: contextOf(home), dates };
}

export function tidePayload(desk: Desk, options: V2Options): TidePayload | null {
  const pack = cached<TidePack | null>(desk, 'tide:' + options.origin, () => {
    const stored = options.bases.tide ?? { kind: 'tide-history', generated_at: desk.bundle.generatedAt ?? '' };
    const doc = options.origin === 'live' ? tideHistoryFromDesk(desk.raw, stored) : stored;
    const history = parseTideHistory(JSON.stringify(doc));
    return history === null ? null : buildTidePack(history);
  });
  if (pack === null || pack.sessions.length === 0) return null;
  const home = homeOf(desk, options);
  return { ...stamp(desk, options), pack, dayOne: home.dayOne, last4: desk.bundle.book?.last4 ?? null };
}

export function mindPayload(desk: Desk, options: V2Options): MindPayload | null {
  const model = cached<MindModel | null>(desk, 'mind:' + options.origin, () => {
    const stored = options.bases.mind ?? { kind: 'mind', generated_at: desk.bundle.generatedAt ?? '' };
    const doc = options.origin === 'live' ? mindHistoryFromDesk(desk.raw, stored) : stored;
    const history = parseMindHistory(JSON.stringify(doc));
    return history === null ? null : buildMind(history);
  });
  if (model === null) return null;
  return { ...stamp(desk, options), model };
}

export type V2Query = { readonly symbol?: string | null; readonly date?: string | null; readonly since?: string | null };

/** Route-level projection: 200 with the payload, 404 for an unknown lot/letter, 503 when the bundle does not parse. */
/** A route answer: the status and the JSON body. */
export type V2Response = { readonly status: number; readonly body: unknown };

export function projectV2(view: string, text: string, query: V2Query, now: string, bases: V2Bases): V2Response {
  if (!isV2View(view)) return { status: 404, body: { error: 'Not found' } };
  const desk = openDesk(text);
  if (desk === null) return { status: 503, body: { error: 'Desk ledger unavailable' } };
  const options: V2Options = { origin: 'live', now, since: sinceOf(query.since ?? null), bases };
  const body =
    view === 'home' ? homePayload(desk, options)
      : view === 'lot' ? (query.symbol ? lotPayload(desk, query.symbol, options) : null)
        : view === 'letter' ? letterPayload(desk, dateOf(query.date ?? null), options)
          : view === 'tide' ? tidePayload(desk, options)
            : mindPayload(desk, options);
  return body === null ? { status: 404, body: { error: 'Not found' } } : { status: 200, body };
}

function sinceOf(value: string | null): string | null {
  if (value === null || value === '') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function dateOf(value: string | null): string | null {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
