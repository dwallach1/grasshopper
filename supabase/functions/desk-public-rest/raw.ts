/**
 * GET /raw — normalized raw ledger rows for the public desk (desk.raw.v3).
 *
 * Read-only: SELECTs only, no RPC, no upsert, no cache table. The browser
 * derives every view from these rows (apps/dashboard/lib/desk-v3). The
 * Cloudflare Worker caches the response at the edge (caches.default, ETag,
 * s-maxage=30, stale-while-revalidate=120), so Postgres sees at most a few
 * reads a minute and zero writes no matter how many people open the site.
 *
 * Scope: the Agentic 7638 book only. PLTR is dropped at the query and again
 * after the read (text rows that name it included). Columns are listed
 * explicitly; no select=*, no meta bags beyond the named keys.
 */

export const RAW_SCHEMA = 'desk.raw.v3';
export const RAW_CONCURRENCY = 4;
export const RAW_CACHE_CONTROL = 'public, max-age=0, s-maxage=30, stale-while-revalidate=120';

const AGENTIC_SNAPSHOTS = 'or=(account_label.ilike.*7638*,account_label.eq.Agentic,account_label.eq.QUANTANAMO)';
const NOT_PLTR = 'symbol=neq.PLTR';

export type RawSource = { table: string; query: (today: string) => string; core?: boolean };

function shiftDate(date: string, days: number): string {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const RAW_SOURCES: readonly RawSource[] = [
  { table: 'account_snapshots', core: true, query: () => 'account_snapshots?select=observed_at,total_value,equity_value,cash,buying_power&' + AGENTIC_SNAPSHOTS + '&order=observed_at.asc,id.asc&limit=5000' },
  { table: 'portfolio_exposure', core: true, query: () => 'portfolio_exposure?select=observed_at,symbol,quantity,average_buy_price,last_price&account_last4=eq.7638&' + NOT_PLTR + '&order=observed_at.desc,id.desc&limit=160' },
  { table: 'position_episodes', core: true, query: () => 'position_episodes?select=id,symbol,status,quantity,average_cost,opened_at,closed_at,thesis_id,invalidation_price,invalidation_note,max_stake_at_entry,starter:meta->starter,earnings_hold:meta->earnings_hold,expected_move:meta->>expected_move,next_report:meta->>next_report,sector:meta->>sector,thesis_lane:meta->>thesis_lane,risk_basis:meta->>risk_basis,seat:meta->>earnings_hold_seat,lot_slot:meta->>lot_slot,cost_usd:meta->>cost_usd&account_key=eq.agentic-7638&' + NOT_PLTR + '&order=opened_at.desc.nullslast&limit=400' },
  { table: 'trade_intents', query: () => 'trade_intents?select=id,position_episode_id,symbol,side,status,mode,notional,quantity,order_type,created_at&account_key=eq.agentic-7638&' + NOT_PLTR + '&order=created_at.desc&limit=600' },
  { table: 'broker_fills', query: () => 'broker_fills?select=id,trade_intent_id,quantity,price,executed_at&order=executed_at.desc&limit=1000' },
  { table: 'trade_outcomes', query: () => 'trade_outcomes?select=id,instrument,thesis_id,opened_at,closed_at,cost,proceeds,fees,realized_pnl,exit_reason,source_id,price_at_entry&account_key=eq.robinhood_agentic_7638&instrument=neq.PLTR&is_paper=eq.false&order=closed_at.desc.nullslast&limit=500' },
  { table: 'lot_risk_state', query: () => 'lot_risk_state?select=lot_id,symbol,ratchet_stage,line_price,line_reason,high_water_price,risk_to_stop_usd,is_earnings_hold,seat_index,changed_at&' + NOT_PLTR + '&order=changed_at.desc&limit=200' },
  { table: 'equity_implied_moves', query: () => 'equity_implied_moves?select=lot_id,symbol,report_date,report_timing,reported,straddle_price,underlying_price,realized_open_gap,realized_implied_ratio,line_jumped&' + NOT_PLTR + '&order=report_date.desc.nullslast&limit=200' },
  { table: 'catalysts', query: (today) => 'catalysts?select=id,symbol,catalyst_type,event_date,summary,status,thesis_id&' + NOT_PLTR + '&event_date=gte.' + shiftDate(today, -3) + '&event_date=lte.' + shiftDate(today, 45) + '&order=event_date.asc,id.asc&limit=200' },
  { table: 'desk_rules', query: () => 'desk_rules?select=rule_id,title,purpose,mechanism,status,verdict,ruling_summary,ruling_date,next_review_date,updated_at&order=rule_id.asc&limit=200' },
  { table: 'research_lessons', query: () => 'research_lessons?select=id,thesis_id,lesson_type,summary,market_regime,incorporated,retired_at,created_at&order=created_at.desc,id.desc&limit=150' },
  { table: 'research_queue', query: () => 'research_queue?select=id,priority,status,topic,reason,created_at,updated_at&status=in.(queued,open,pending,claimed)&order=priority.desc.nullslast,created_at.desc&limit=80' },
  { table: 'agent_narration', query: () => 'agent_narration?select=id,ts,steward,kind,text,symbol,severity&published=eq.true&or=(symbol.is.null,symbol.neq.PLTR)&order=ts.desc&limit=240' },
  { table: 'daily_letter', query: () => 'daily_letter?select=steward,session_date,body,numbers,published_at&order=session_date.desc&limit=60' },
  { table: 'benchmark_closes', query: () => 'benchmark_closes?select=symbol,session_date,close&symbol=eq.SPY&session_date=gte.2026-08-01&order=session_date.asc&limit=1000' },
  { table: 'runs', query: () => 'runs?select=id,run_type,started_at,completed_at&order=started_at.desc,id.desc&limit=60' },
  { table: 'desk_agents', query: () => 'desk_agents?select=slug,display_name,role_title,accent,status,heartbeat_at&order=sort_order.asc,slug.asc' },
];

export const RAW_TABLE_NAMES: ReadonlySet<string> = new Set(RAW_SOURCES.map((s) => s.table));

type Row = Record<string, unknown>;
export type RowReader = (query: string) => Promise<unknown[]>;

const PLTR_TEXT = /\bPLTR\b/i;
const TEXT_KEYS: Record<string, readonly string[]> = {
  agent_narration: ['text'],
  research_lessons: ['summary'],
  research_queue: ['topic', 'reason'],
  daily_letter: ['body'],
  // desk_rules: see RULE_TEXT_KEYS. Rule prose is redacted, not dropped, so
  // active rules stay visible.
  catalysts: ['summary'],
};

/**
 * desk_rules prose can name the restricted symbol or company (e.g. the
 * compliance line "never PLTR") in fields other than title. Redact those
 * mentions in place so the rule itself stays intact.
 */
const RESTRICTED_TEXT = /\b(PLTR|Palantir)\b/gi;
const RESTRICTED_REPLACEMENT = 'restricted symbol';
const RULE_TEXT_KEYS = ['title', 'purpose', 'mechanism', 'ruling_summary'] as const;

export function redactRestricted(text: string): string {
  return text.replace(RESTRICTED_TEXT, RESTRICTED_REPLACEMENT);
}

function redactRule(r: Row): Row {
  let out = r;
  for (const k of RULE_TEXT_KEYS) {
    const v = r[k];
    if (typeof v === 'string') {
      const red = redactRestricted(v);
      if (red !== v) {
        if (out === r) out = { ...r };
        out[k] = red;
      }
    }
  }
  return out;
}

function isRow(v: unknown): v is Row {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Post-read guard: no PLTR symbol, no text row that names PLTR, desk_rules prose redacted, fills only for kept intents. */
export function scrubRaw(tables: Record<string, Row[]>): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const [table, rows] of Object.entries(tables)) {
    const textKeys = TEXT_KEYS[table] ?? [];
    out[table] = rows.filter((r) => {
      const sym = r.symbol ?? r.instrument;
      if (typeof sym === 'string' && sym.trim().toUpperCase() === 'PLTR') return false;
      return !textKeys.some((k) => typeof r[k] === 'string' && PLTR_TEXT.test(r[k] as string));
    });
  }
  if (out.desk_rules) out.desk_rules = out.desk_rules.map(redactRule);
  const intents = new Set((out.trade_intents ?? []).map((r) => r.id));
  if (out.broker_fills) out.broker_fills = out.broker_fills.filter((f) => intents.has(f.trade_intent_id));
  return out;
}

function nyToday(now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

async function limited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await work(item);
    }
  });
  await Promise.all(lanes);
}

export type RawPayload = {
  schema: typeof RAW_SCHEMA;
  generated_at: string;
  account: '7638';
  tables: Record<string, Row[]>;
  missing: Record<string, string>;
};

/** Reads every source (4 in flight). A core-table miss throws: never serve an empty book. */
export async function buildRaw(read: RowReader, now = Date.now()): Promise<RawPayload> {
  const today = nyToday(now);
  const tables: Record<string, Row[]> = {};
  const missing: Record<string, string> = {};
  const coreFailures: string[] = [];
  await limited(RAW_SOURCES, RAW_CONCURRENCY, async (src) => {
    try {
      const rows = await read(src.query(today));
      tables[src.table] = rows.filter(isRow);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'read_failed';
      tables[src.table] = [];
      missing[src.table] = reason;
      if (src.core) coreFailures.push(src.table);
    }
  });
  if (coreFailures.length) throw new Error('raw_core_unavailable:' + coreFailures.sort().join(','));
  const ordered: Record<string, Row[]> = {};
  for (const src of RAW_SOURCES) ordered[src.table] = tables[src.table] ?? [];
  return { schema: RAW_SCHEMA, generated_at: new Date(now).toISOString(), account: '7638', tables: scrubRaw(ordered), missing };
}
