/**
 * steward-rpc: the HTTPS path for steward ledger writes (BANDIT live_trade_clip / mark_clip / exit_clip,
 * ODDSBORNE pm_enter / pm_watch / pm_exit / pm_fills_sync / session pm_notes (oddsborne_insert_note),
 * steward_close_lesson (BANDIT, ODDSBORNE and,
 * since 65, QUANTANAMO's equity lots),
 * steward_log_decision for a scoreable enter or skip — QUANTANAMO included — and the decision marks that
 * score them: steward_pending_decision_marks / steward_record_decision_mark, 58_decision_marks.sql).
 *
 * Why: the agent box only egresses HTTPS. Raw Postgres (pooler 5432/6543) times out there, so the
 * steward scripts call this function instead of opening a psycopg connection.
 *
 * Auth is the steward's own Postgres login: `Authorization: Basic base64("<steward>_worker:<password>")`.
 * The function opens a connection AS that role, so every grant, RLS policy, trigger and gate the
 * direct connection had still applies (no service_role, no new secret). verify_jwt is off because the
 * stewards hold no Supabase API key; a wrong password fails at Postgres login.
 *
 * Body: {"fn": "<allowlisted function>", "args": {...}}. Each call runs
 *   select public.<fn>($1::text::jsonb)::text
 * in one transaction (the SQL functions are SECURITY INVOKER; supabase/schemas/50_steward_entry_rpc.sql,
 * 51_steward_exit_rpc.sql, and 72_oddsborne_insert_note.sql).
 * The jsonb result is returned verbatim as text so numerics keep their exact digits.
 * "ping" is built in: it returns the connected role and the database time (read-only).
 */
import postgres from 'npm:postgres@3.4.5';

const ALLOWED: Record<string, ReadonlySet<string>> = {
  quantanamo_worker: new Set([
    'steward_log_decision',
    // sizing wrapper; owed_feedback is on the response and does not change the gate
    'steward_entry_guidance',
    // name the fact when a buy reverses a recent pass (supabase/schemas/110_unnamed_pass_reversal.sql)
    'steward_name_pass_reversal',
    // horizon marks for logged equity passes (supabase/schemas/58_decision_marks.sql; quantanamo/pass_marks.py)
    'steward_pending_decision_marks',
    'steward_record_decision_mark',
    // earnings straddle for open equity lots (supabase/schemas/80_equity_implied_move_risk.sql; earnings_implied.py)
    'steward_open_equity_lots',
    'steward_record_equity_implied_move',
    // lots with no current implied-move row (supabase/schemas/81_equity_implied_move_gaps.sql)
    'steward_implied_move_gaps',
    // realized move after the print (supabase/schemas/82_equity_earnings_score.sql)
    'steward_record_equity_earnings_score',
    'steward_earnings_score_pending',
    'steward_record_earnings_lesson',
    'steward_earnings_scorecard',
    // heartbeat + desk rules (supabase/schemas/60_steward_fixes_lessons.sql)
    'quantanamo_touch_heartbeat',
    'steward_desk_rules',
    // sell-now list and the check that records first-seen (67_breach_escalation_line_after_add.sql)
    'escalated_breaches',
    'note_actionable_breaches',
    // close lessons on equity lots (position_episodes), ledger delta + loss clamp
    // (supabase/schemas/65_quantanamo_close_lesson.sql)
    'steward_close_lesson',
    // one disposition when a closed clip has no new lesson (118_steward_dispose_closed_clip.sql)
    'steward_dispose_closed_clip',
    // shadow lesson loop (supabase/schemas/87_shadow_lesson_loop.sql). Measurement and a sheet label. Not a gate.
    'quantanamo_score_ah_open_shadow',
    'quantanamo_record_cohort_flag',
    'earnings_sheet_slot',
    // full-calendar earnings sheet (supabase/schemas/98_earnings_sheet_coverage.sql; earnings_sheet.py)
    'steward_symbols_present',
    'steward_write_earnings_sheet',
    // company-facts sectors for the ontology proposer (supabase/schemas/105_ontology_sector_membership.sql)
    'symbol_sector_gaps',
    'symbol_sector_vault',
    'upsert_symbol_sector',
    // phase-3 paper signals only (supabase/schemas/122_quantanamo_paper_signals.sql)
    'steward_record_paper_signal',
    'steward_paper_signals',
    // official SPY closes (supabase/schemas/123_benchmark_closes.sql; spy_closes.py)
    'upsert_benchmark_closes',
    // phase-4 frozen specs and research results (supabase/schemas/132_quantanamo_prereg.sql)
    'steward_record_prereg_look',
    'steward_record_edge_test',
    // orrery daily marks, ratchet, book, narration, letters, paper scores, pass marks
    'steward_lot_mark_inputs',
    'upsert_lot_daily_marks',
    'upsert_lot_risk_state',
    'steward_book_daily_inputs',
    'upsert_book_daily_state',
    'append_agent_narration',
    'steward_narration_sources',
    'append_daily_letter',
    'upsert_paper_rule_daily',
    'steward_normalize_pass_reasons',
    'steward_pass_mark_inputs',
    'upsert_decision_session_marks',
  ]),
  oddsborne_worker: new Set([
    'steward_entry_guidance',
    'oddsborne_entry_upsert_market',
    'oddsborne_entry_record_order',
    'oddsborne_entry_record_fills',
    'oddsborne_entry_upsert_position',
    'oddsborne_entry_heartbeat',
    // exits / marks / P&L / lessons (supabase/schemas/51_steward_exit_rpc.sql)
    'oddsborne_position_get',
    'oddsborne_open_positions',
    'oddsborne_order_get',
    'oddsborne_order_set_status',
    'oddsborne_mark_position',
    'oddsborne_exit_record',
    'oddsborne_pnl_snapshot',
    // session scan/skip notes (supabase/schemas/72_oddsborne_insert_note.sql)
    'oddsborne_insert_note',
    'steward_close_lesson',
    'steward_log_decision',
    // closing-line marks for logged decisions (supabase/schemas/58_decision_marks.sql)
    'steward_record_decision_mark',
    // venue ids + settlement for decision markets (supabase/schemas/59_decision_sides_markets.sql)
    'oddsborne_decision_markets',
    'oddsborne_sync_decision_market',
    // heartbeat + desk rules (supabase/schemas/60_steward_fixes_lessons.sql)
    'oddsborne_touch_heartbeat',
    'steward_desk_rules',
    'escalated_breaches',
    'note_actionable_breaches',
  ]),
  bandit_worker: new Set([
    'steward_entry_guidance',
    'bandit_entry_open_order',
    'bandit_entry_reject_order',
    'bandit_entry_record_fill',
    'bandit_shadow_exit_marks',
    'bandit_write_shadow_exit',
    // exits / marks / P&L / lessons (supabase/schemas/51_steward_exit_rpc.sql)
    'bandit_position_get',
    'bandit_open_positions',
    'bandit_mark_position',
    'bandit_exit_open_order',
    'bandit_exit_record_fill',
    'bandit_annotate_pnl',
    'bandit_pnl_snapshot',
    'steward_close_lesson',
    'steward_log_decision',
    // horizon marks for logged passes (supabase/schemas/58_decision_marks.sql; pass_marks.py)
    'steward_pending_decision_marks',
    'steward_record_decision_mark',
    // read-only thesis pass list for edge2_path_score.py (supabase/schemas/69_bandit_decision_passes.sql)
    'bandit_decision_passes',
    // heartbeat + desk rules (supabase/schemas/60_steward_fixes_lessons.sql)
    'bandit_touch_heartbeat',
    'steward_desk_rules',
    'escalated_breaches',
    'note_actionable_breaches',
  ]),
};
const FN_RE = /^[a-z][a-z0-9_]{2,62}$/;
const MAX_BODY = 512 * 1024;

function reply(status: number, body: string): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

function fail(status: number, code: string, message: string, extra: Record<string, unknown> = {}): Response {
  return reply(status, JSON.stringify({ ok: false, error: { code, message, ...extra } }));
}

function credentials(req: Request): { role: string; password: string } | null {
  const header = req.headers.get('authorization') || '';
  const m = header.match(/^Basic\s+([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  let decoded = '';
  try {
    decoded = atob(m[1]);
  } catch {
    return null;
  }
  const i = decoded.indexOf(':');
  if (i < 1) return null;
  return { role: decoded.slice(0, i), password: decoded.slice(i + 1) };
}

/** Same database the platform hands this function (SUPABASE_DB_URL), logged in as the steward role. */
function dbTarget(role: string): { host: string; port: number; username: string; database: string } {
  const raw = Deno.env.get('SUPABASE_DB_URL');
  if (!raw) throw new Error('SUPABASE_DB_URL not set');
  const url = new URL(raw);
  const platformUser = decodeURIComponent(url.username);
  const dot = platformUser.indexOf('.');
  // Pooler URLs carry "<user>.<project ref>"; direct URLs carry the bare role.
  const username = dot > 0 ? `${role}${platformUser.slice(dot)}` : role;
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    username,
    database: decodeURIComponent(url.pathname.replace(/^\//, '')) || 'postgres',
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return fail(405, 'method', 'POST only');
  const cred = credentials(req);
  if (!cred || !Object.hasOwn(ALLOWED, cred.role)) return fail(401, 'auth', 'Basic auth as a steward worker role is required');

  const text = await req.text();
  if (text.length > MAX_BODY) return fail(413, 'too_large', 'body over 512 KiB');
  let body: { fn?: unknown; args?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, 'bad_json', 'body is not JSON');
  }
  const fn = typeof body.fn === 'string' ? body.fn : '';
  const isPing = fn === 'ping';
  if (!isPing && (!FN_RE.test(fn) || !ALLOWED[cred.role].has(fn))) {
    return fail(403, 'fn_not_allowed', `${fn || '(none)'} is not callable by ${cred.role}`);
  }
  const args = body.args === undefined ? {} : body.args;
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return fail(400, 'bad_args', 'args must be a JSON object');
  }

  let target;
  try {
    target = dbTarget(cred.role);
  } catch (e) {
    return fail(500, 'config', (e as Error).message);
  }
  const sql = postgres({
    ...target,
    password: cred.password,
    ssl: 'require',
    max: 1,
    prepare: false,
    idle_timeout: 5,
    connect_timeout: 10,
    connection: { application_name: `steward-rpc:${cred.role}` },
  });
  try {
    const query = isPing
      ? `select jsonb_build_object('role', current_user, 'db_time', now(), 'fn', 'ping')::text as r`
      : `select public.${fn}($1::text::jsonb)::text as r`; // text param: sent verbatim, not re-encoded
    const rows = await sql.unsafe(query, isPing ? [] : [JSON.stringify(args)]);
    const result = rows[0]?.r ?? 'null';
    return reply(200, `{"ok":true,"fn":${JSON.stringify(fn)},"result":${result}}`);
  } catch (e) {
    const err = e as { code?: string; message?: string; detail?: string; hint?: string };
    const code = err.code || '';
    if (code === '28P01' || code === '28000') return fail(401, 'auth', 'Postgres login failed for this role');
    const isSqlState = /^[0-9A-Z]{5}$/.test(code);
    if (!isSqlState || code.startsWith('08')) {
      return fail(502, 'db_unreachable', (err.message || 'connection failed').slice(0, 300));
    }
    return fail(422, 'sql', (err.message || 'error').slice(0, 1000), {
      sqlstate: code,
      detail: err.detail ? String(err.detail).slice(0, 1000) : undefined,
      hint: err.hint ? String(err.hint).slice(0, 300) : undefined,
    });
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
});
