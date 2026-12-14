import { describe, expect, test } from 'bun:test';

import { PUBLIC_DESK_REFRESH_FAILED, toPublicDeskSnapshot } from '@quantanamo/contracts/desk-snapshot';

import { fallbackTeam } from '../../../apps/dashboard/lib/desk-team';
import { emptyLedgerWatchdog } from '../../../apps/dashboard/lib/ledger-watchdog';

import { handleDeskApi, isWriteMethod, redirectFor } from './desk-api';
import { jwtRole, liveReaderReady } from './desk-live';

const liveSample = toPublicDeskSnapshot({
  generated_at: '2026-09-09T14:00:00.000Z',
  source: 'postgrest',
  theses: [{ id: 'neocloud_compute', status: 'hardening' }],
  book: { current_nav: 5120, starting_nav: 5000, observed_at: '2026-09-09T13:55:00.000Z', names: [] },
  routines: [{ id: 'market_scan', status: 'live' }],
  ontology_actions: [],
});

const localAnon =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

function fakeJwt(role: string): string {
  const payload = Buffer.from(JSON.stringify({ iss: 'supabase-demo', role, exp: 1983812996 })).toString('base64url');
  return `eyJhbGciOiJub25lIn0.${payload}.sig`;
}

function env(extra: {
  DESK_SUPABASE_URL?: string;
  DESK_READER_APIKEY?: string;
  DESK_READER_JWT?: string;
} = {}) {
  return extra;
}

const readerEnv = {
  DESK_SUPABASE_URL: 'https://xqungxapqicdmboniezz.supabase.co',
  DESK_READER_APIKEY: localAnon,
  DESK_READER_JWT: fakeJwt('desk_public_reader'),
};

describe('public desk Worker API', () => {
  test('GET /api/desk loads the live ledger only', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => liveSample,
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      source: string;
      generated_at: string;
      ontology_actions: unknown[];
      book: { current_nav: number | null };
    };
    expect(body.source).toBe('snapshot');
    expect(body.generated_at).toBe('2026-09-09T14:00:00.000Z');
    expect(body.ontology_actions).toEqual([]);
    expect(body.book.current_nav).toBe(5120);
    expect(response.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=45, stale-while-revalidate=90',
    );
    expect(response.headers.get('content-security-policy') || '').toContain("connect-src 'self'");
  });

  test('live read failure is a 503, not a published copy', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => {
        throw new Error('postgrest down');
      },
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Desk ledger unavailable' });
  });

  test('a stale last-good serve is the same ledger with a stale marker', async () => {
    const json = JSON.stringify(liveSample);
    const response = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => ({
        desk: liveSample,
        json,
        generated_at: liveSample.generated_at,
        stale: true,
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-desk-stale')).toBe('1');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe(json);
  });

  test('health from a stale serve stays ok and names the last good ledger', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        desk: liveSample,
        json: JSON.stringify(liveSample),
        generated_at: liveSample.generated_at,
        stale: true,
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-desk-stale')).toBe('1');
    const body = await response.json() as { ok: boolean; stale?: boolean; notice?: string; generated_at: string };
    expect(body.ok).toBe(true);
    expect(body.stale).toBe(true);
    expect(body.notice).toBe(PUBLIC_DESK_REFRESH_FAILED);
    expect(body.generated_at).toBe('2026-09-09T14:00:00.000Z');
  });

  test('an aged bundle is cache age, and a recent mark is the ledger', async () => {
    const now = Date.now();
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        desk: liveSample,
        json: JSON.stringify(liveSample),
        generated_at: '2026-11-27T13:52:00.000Z',
        bundle_refreshing: true,
        ledger_snapshot_at: new Date(now - 60_000).toISOString(),
        ledger_mark_at: new Date(now - 30_000).toISOString(),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-desk-stale')).toBeNull();
    const body = await response.json() as {
      ok: boolean;
      generated_at: string;
      stale?: boolean;
      notice?: string;
      bundle_generated_at: string;
      bundle_stale: boolean;
      bundle_age_s: number;
      bundle_refreshing: boolean;
      ledger_snapshot_age_s: number;
      ledger_mark_age_s: number;
      market_session: { open: boolean; status: string };
    };
    expect(body.ok).toBe(true);
    expect(body.stale).toBeUndefined();
    expect(body.notice).toBeUndefined();
    expect(body.generated_at).toBe('2026-11-27T13:52:00.000Z');
    expect(body.bundle_generated_at).toBe(body.generated_at);
    expect(body.bundle_stale).toBe(true);
    expect(body.bundle_age_s).toBeGreaterThan(60 * 60);
    expect(body.bundle_refreshing).toBe(true);
    expect(body.ledger_snapshot_age_s).toBeGreaterThanOrEqual(59);
    expect(body.ledger_snapshot_age_s).toBeLessThan(90);
    expect(body.ledger_mark_age_s).toBeGreaterThanOrEqual(29);
    expect(body.ledger_mark_age_s).toBeLessThan(45);
    expect(['open', 'closed', 'holiday', 'weekend', 'pre_open']).toContain(body.market_session.status);

    const desk = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => ({
        desk: liveSample,
        json: JSON.stringify(liveSample),
        generated_at: liveSample.generated_at,
      }),
    );
    expect(desk.status).toBe(200);
    const deskBody = await desk.json() as Record<string, unknown>;
    expect(deskBody.bundle_stale).toBeUndefined();
    expect(deskBody.bundle_refreshing).toBeUndefined();
    expect(deskBody.market_session).toBeUndefined();
    expect(deskBody.ledger_mark_at).toBeUndefined();
    expect(deskBody.generated_at).toBe(liveSample.generated_at);
  });

  test('health names a degraded section when the snapshot carries read_notes', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        read_notes: ['backtest_artifacts:500'],
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as { ok: boolean; partial?: string[]; stale?: boolean };
    expect(body.ok).toBe(true);
    expect(body.partial).toEqual(['backtest_artifacts:500']);
    expect(body.stale).toBeUndefined();
  });

  test('a failed live read serves the edge-cached desk instead of inventing one', async () => {
    const json = JSON.stringify(liveSample);
    const cache = {
      async match(request: Request) {
        const url = new URL(request.url);
        if (url.pathname === '/api/desk' && url.search === '') {
          return new Response(json, { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return undefined;
      },
      async put() {},
    };
    const previous = (globalThis as { caches?: unknown }).caches;
    (globalThis as { caches?: { default?: unknown } }).caches = { default: cache };
    try {
      const response = await handleDeskApi(
        new Request('https://desk.test/api/desk?r=123'),
        env(readerEnv),
        async () => {
          throw new Error('desk_bundle_503');
        },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('x-desk-stale')).toBe('1');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe(json);
    } finally {
      (globalThis as { caches?: unknown }).caches = previous;
    }
  });

  test('missing reader credentials are a 503, not a silent KV fallback', async () => {
    const empty = await handleDeskApi(new Request('https://desk.test/api/desk'), env());
    expect(empty.status).toBe(503);
    expect(await empty.json()).toEqual({ error: 'Desk ledger unavailable' });
  });

  test('write methods never mutate ledger from public routes', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await handleDeskApi(
        new Request('https://desk.test/api/desk', { method }),
        env(readerEnv),
        async () => liveSample,
      );
      expect(response.status).toBe(405);
      expect(await response.json()).toEqual({ error: 'Method not allowed' });
    }
    expect(isWriteMethod('GET')).toBe(false);
  });

  test('GET /api/health is live-only too', async () => {
    const ok = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => liveSample,
    );
    expect(ok.status).toBe(200);
    const healthBody = await ok.json() as Record<string, unknown>;
    expect(healthBody).toEqual(expect.objectContaining({
      ok: true,
      generated_at: '2026-09-09T14:00:00.000Z',
      source: 'live',
      marks_lagging: false,
      stale_opens: 0,
      resolved_still_open: 0,
      stale_catalog: 0,
      invalidation_breaches: 0,
      lots_missing_invalidation: 0,
      integrity_issues: 0,
      watchdog: {
        watchdog_available: false,
        invalidation_breaches: 0,
        breaches_actionable: 0,
        breaches_review_at_open: 0,
        lots_missing_invalidation: 0,
        integrity_issues: 0,
        integrity_errors: 0,
        integrity: {},
        exposure_over_budget: 0,
        learning_gaps: { quantanamo: 0, oddsborne: 0, bandit: 0 },
        unscoreable_decisions: { quantanamo: 0, oddsborne: 0, bandit: 0 },
        breaches_escalated: 0,
        escalated: [],
        equity_implied_move_gaps: 0,
        stale_queued_tests: null,
        unlinked_named_lessons: null,
        ontology_freshness: null,
        learning_stalls: [],
        learning_loop_stalled: false,
        learning_loop_reason: null,
        lesson_compounding: null,
        closed_clip_feedback: null,
        resolved_test_undisposed: null,
        survived_test_unbound: null,
        research_id_sequences: null,
        research_id_sequence_line: null,
        rules_not_taking: [],
        unclassified_repeats: null,
        earnings_sheet_stale: null,
        unnamed_pass_reversals: null,
      },
      learning: {
        to_review: 0,
        lessons_open: 0,
        recorded_lessons: 0,
        kept_seeds: 0,
        lessons_incorporated: 0,
        beliefs_in_force: 0,
        open_books: 0,
        open_books_tagged: 0,
        open_books_gate_ok: 0,
        open_books_legacy_untagged: 0,
        open_books_missing_gate: 0,
      },
    }));
    expect(healthBody.bundle_generated_at).toBe('2026-09-09T14:00:00.000Z');
    expect(healthBody.bundle_stale).toBe(true);
    expect(healthBody.bundle_refreshing).toBe(false);
    expect(healthBody.ledger_snapshot_at).toBeNull();
    expect(healthBody.ledger_mark_at).toBeNull();
    expect(healthBody.market_session).toEqual(expect.objectContaining({
      date: expect.any(String),
      open: expect.any(Boolean),
    }));
    expect(ok.headers.get('cache-control')).toBe('no-store');
    const down = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(),
    );
    expect(down.status).toBe(503);
  });

  test('learning-loop gaps do not make /api/health not-ok', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        watchdog: {
          ...emptyLedgerWatchdog(),
          available: true,
          learning_gaps: { quantanamo: 1, oddsborne: 2, bandit: 0 },
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      integrity_issues: number;
      invalidation_breaches: number;
      watchdog: { learning_gaps: { quantanamo: number; oddsborne: number; bandit: number }; integrity_issues: number };
    };
    expect(body.ok).toBe(true);
    expect(body.integrity_issues).toBe(0);
    expect(body.invalidation_breaches).toBe(0);
    expect(body.watchdog.integrity_issues).toBe(0);
    expect(body.watchdog.learning_gaps).toEqual({ quantanamo: 1, oddsborne: 2, bandit: 0 });
  });

  test('an unwritten implied move is counted and /api/health stays ok', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        watchdog: {
          ...emptyLedgerWatchdog(),
          available: true,
          equity_implied_move_gaps: 2,
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as { ok: boolean; watchdog: { equity_implied_move_gaps: number } };
    expect(body.ok).toBe(true);
    expect(body.watchdog.equity_implied_move_gaps).toBe(2);
  });

  test('a pass reversed with no new fact is on /api/health and /api/desk, and health stays ok', async () => {
    const line = 'RBRK was bought Mon 11/30 after a pass on Fri 11/27, and no new fact was named.';
    const reversals = {
      n: 1,
      lines: [line],
      rows: [],
    };
    const desk = {
      ...liveSample,
      watchdog: {
        ...emptyLedgerWatchdog(),
        available: true,
        unnamed_pass_reversals: reversals,
      },
    };
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => desk,
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      watchdog: { unnamed_pass_reversals: { n: number; lines: string[] } };
    };
    expect(body.ok).toBe(true);
    expect(body.watchdog.unnamed_pass_reversals).toEqual(reversals);
    const page = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => desk,
    );
    expect(page.status).toBe(200);
    const pageBody = await page.json() as {
      watchdog: { unnamed_pass_reversals: typeof reversals };
    };
    expect(pageBody.watchdog.unnamed_pass_reversals).toEqual(reversals);
  });

  test('lessons that were not folded stall the learning loop and /api/health stays ok', async () => {
    const compounding = {
      lessons_7d: 15,
      playbook_rules_7d: 0,
      non_rescore_beliefs_7d: 0,
      open_lessons: 35,
      open_lessons_older_than_7d: 22,
      open_lessons_older_than_14d: null,
      open_lessons_older_than_30d: null,
      open_lessons_older_than_14d_prior_week: null,
      oldest_open_lesson: null,
      needs_disposition_n: null,
      needs_disposition: [],
      days_since_last_incorporation: 4,
      stalled: true,
      reason: '15 lessons this week, none folded into the playbook; 288 came back twice and is still open',
      ready_to_fold: [{
        lesson_id: 288,
        summary: '6/6 streak alone carried no day-0 edge in the AI-drawdown regime.',
        created_at: '2026-11-26T00:36:34.411251+00:00',
        open_days: 6,
        confirmations: 2,
        confirmation_ids: [293, 298],
        caveats: [{
          lesson_id: 300,
          role: 'refinement' as const,
          summary: "GTLB miss vs lesson 288's qualifying test.",
        }],
      }],
    };
    const desk = {
      ...liveSample,
      watchdog: {
        ...emptyLedgerWatchdog(),
        available: true,
        lesson_compounding: compounding,
      },
    };
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => desk,
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      watchdog: {
        learning_loop_stalled: boolean;
        learning_loop_reason: string | null;
        lesson_compounding: typeof compounding;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.watchdog.learning_loop_stalled).toBe(true);
    expect(body.watchdog.learning_loop_reason).toContain('288');
    expect(body.watchdog.lesson_compounding.ready_to_fold[0]?.lesson_id).toBe(288);
    const page = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => desk,
    );
    expect(page.status).toBe(200);
    const pageBody = await page.json() as {
      watchdog: { lesson_compounding: typeof compounding };
    };
    expect(pageBody.watchdog.lesson_compounding.ready_to_fold[0]?.confirmations).toBe(2);
  });

  test('stalled queued tests are counted and /api/health stays ok', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        watchdog: {
          ...emptyLedgerWatchdog(),
          available: true,
          stale_queued_tests: {
            n: 18,
            quantanamo: 18,
            oddsborne: 0,
            bandit: 0,
            unknown: 0,
            theses: [{ thesis_id: 'earnings_gap_structure', steward: 'quantanamo', n: 17 }],
          },
          unlinked_named_lessons: 1,
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      watchdog: {
        stale_queued_tests: { n: number; quantanamo: number } | null;
        unlinked_named_lessons: number | null;
        learning_loop_stalled: boolean;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.watchdog.stale_queued_tests).toMatchObject({ n: 18, quantanamo: 18 });
    expect(body.watchdog.unlinked_named_lessons).toBe(1);
    expect(body.watchdog.learning_loop_stalled).toBe(false);
  });

  test('a rule that came back is on /api/health and /api/desk, and health stays ok', async () => {
    const rulesNotTaking = [{
      lesson_ids: [197, 223, 226, 241, 245],
      thesis_id: 'earnings_gap_structure',
      summary: 'AAON was again outside the screened universe.',
      came_back: 4,
      violations: 4,
      unclassified: 0,
      rule_costs: 0,
      cost_summaries: [],
      fix_ref: 'PR #204',
      shipped_at: '2026-11-11T18:45:33Z',
      status: 'fix_shipped_watching',
      failed_lesson_id: null,
    }, {
      lesson_ids: [156, 233, 240, 243, 246, 253],
      thesis_id: 'earnings_gap_structure',
      summary: 'The pass-after-open rule stands.',
      came_back: 5,
      violations: 1,
      unclassified: 0,
      rule_costs: 0,
      cost_summaries: [],
      fix_ref: null,
      shipped_at: null,
      status: 'holding',
      failed_lesson_id: null,
    }, {
      lesson_ids: [117, 124, 135],
      thesis_id: 'earnings_gap_structure',
      summary: 'Beat-fade in a weak tape is sector-specific.',
      came_back: 2,
      violations: 0,
      unclassified: 0,
      rule_costs: 0,
      cost_summaries: [],
      fix_ref: null,
      shipped_at: null,
      status: 'refining',
      failed_lesson_id: null,
    }, {
      lesson_ids: [179, 188, 199, 204],
      thesis_id: 'earnings_gap_structure',
      summary: 'The last earnings-hold slot went to a below-gate name.',
      came_back: 3,
      violations: 1,
      unclassified: 0,
      rule_costs: 0,
      cost_summaries: [],
      fix_ref: 'PR #10',
      shipped_at: '2026-10-01T00:00:00Z',
      status: 'fix_failed',
      failed_lesson_id: 204,
    }];
    const desk = {
      ...liveSample,
      watchdog: {
        ...emptyLedgerWatchdog(),
        available: true,
        rules_not_taking: rulesNotTaking,
        lesson_came_back: [{ lesson_id: 197, came_back: 3 }],
      },
    };
    const health = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => desk,
    );
    expect(health.status).toBe(200);
    const healthBody = await health.json() as {
      ok: boolean;
      watchdog: { rules_not_taking: typeof rulesNotTaking };
    };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.watchdog.rules_not_taking).toEqual(rulesNotTaking);
    const page = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => desk,
    );
    expect(page.status).toBe(200);
    const pageBody = await page.json() as {
      watchdog: {
        rules_not_taking: typeof rulesNotTaking;
        lesson_came_back: { lesson_id: number; came_back: number }[];
      };
    };
    expect(pageBody.watchdog.rules_not_taking).toEqual(rulesNotTaking);
    expect(pageBody.watchdog.lesson_came_back).toEqual([{ lesson_id: 197, came_back: 3 }]);
  });

  test('a stale earnings sheet is on /api/health and /api/desk, and health stays ok', async () => {
    const earningsSheetStale = {
      stale: true,
      last_sheet_at: '2026-11-12T13:16:51.902073+00:00',
      sessions_missed: 3,
      latest_entry_session: '2026-11-17',
    };
    const desk = {
      ...liveSample,
      watchdog: {
        ...emptyLedgerWatchdog(),
        available: true,
        earnings_sheet_stale: earningsSheetStale,
      },
    };
    const health = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => desk,
    );
    expect(health.status).toBe(200);
    const healthBody = await health.json() as {
      ok: boolean;
      watchdog: { earnings_sheet_stale: typeof earningsSheetStale };
    };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.watchdog.earnings_sheet_stale).toEqual(earningsSheetStale);
    const page = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => desk,
    );
    expect(page.status).toBe(200);
    const pageBody = await page.json() as {
      watchdog: { earnings_sheet_stale: typeof earningsSheetStale };
    };
    expect(pageBody.watchdog.earnings_sheet_stale).toEqual(earningsSheetStale);
  });

  test('a queued test past five trading days is a learning-loop stall and /api/health stays ok', async () => {
    const sentence = 'A test of earnings gap structure has been waiting 12 trading days. Lessons that depend on it still have no verdict.';
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        watchdog: {
          ...emptyLedgerWatchdog(),
          available: true,
          stale_queued_tests: {
            n: 4,
            quantanamo: 4,
            oddsborne: 1,
            bandit: 0,
            unknown: 0,
            theses: [
              { thesis_id: 'earnings_gap_structure', steward: 'quantanamo', n: 4 },
              { thesis_id: 'old_book', steward: 'oddsborne', n: 1 },
            ],
          },
          learning_stalls: [sentence],
          ontology_freshness: {
            last_first_seen_at: '2026-10-30T00:32:29.675258+00:00',
            last_seen_at: '2026-10-30T23:26:33.782284+00:00',
            newest_evidence_at: '2026-11-02T16:45:49.773973+00:00',
            last_run_at: '2026-11-02T18:15:01.96345+00:00',
            evidence_through: '2026-11-02T16:45:49.773973+00:00',
            considered: 12,
            proposed: 0,
            skipped: 12,
            lag_hours: 0.2,
            lagging: false,
            created_7d: 28,
            pending: 24,
            starved: false,
          },
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      watchdog: {
        learning_stalls: string[];
        learning_loop_stalled: boolean;
        ontology_freshness: { lagging: boolean; proposed: number } | null;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.watchdog.learning_loop_stalled).toBe(true);
    expect(body.watchdog.learning_stalls.length).toBeGreaterThan(0);
    expect(body.watchdog.learning_stalls.every((line) => line.trim().length > 0)).toBe(true);
    expect(body.watchdog.learning_stalls).toEqual([sentence]);
    expect(body.watchdog.ontology_freshness).toMatchObject({ lagging: false, proposed: 0 });
  });

  test('a starved ontology grind with new notes is a learning-loop flag on /api/health and /api/desk', async () => {
    const sentence = 'Ontology grind is starved: 24 earnings names have no sector. Fill them from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.';
    const ontologyFreshness = {
      last_first_seen_at: '2026-11-24T16:05:00.000Z',
      last_seen_at: '2026-11-24T16:05:00.000Z',
      newest_evidence_at: '2026-11-30T16:05:43.778819+00:00',
      last_run_at: '2026-11-30T18:15:02.128197+00:00',
      evidence_through: '2026-11-30T16:05:43.778819+00:00',
      considered: 266,
      proposed: 0,
      skipped: 266,
      lag_hours: 0.2,
      lagging: false,
      created_7d: 0,
      pending: 0,
      starved: true,
      learning_loop: true,
      learning_loop_reason: 'sector_gaps' as const,
      sector_gaps: {
        n: 24,
        window_days: 45,
        symbols: ['MRVL', 'ASAN', 'MDB', 'OKTA'],
      },
    };
    const payload = {
      ...liveSample,
      watchdog: {
        ...emptyLedgerWatchdog(),
        available: true,
        learning_stalls: [sentence],
        ontology_freshness: ontologyFreshness,
      },
    };
    const health = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => payload,
    );
    expect(health.status).toBe(200);
    const healthBody = await health.json() as {
      ok: boolean;
      watchdog: {
        learning_loop_stalled: boolean;
        learning_stalls: string[];
        ontology_freshness: {
          learning_loop?: boolean;
          starved: boolean;
          learning_loop_reason?: string | null;
          sector_gaps?: { n: number; window_days: number; symbols?: string[] };
        } | null;
      };
    };
    expect(healthBody.ok).toBe(true);
    expect(healthBody.watchdog.learning_loop_stalled).toBe(true);
    expect(healthBody.watchdog.learning_stalls?.length).toBeGreaterThan(0);
    expect(healthBody.watchdog.learning_stalls?.every((line) => line.trim().length > 0)).toBe(true);
    expect(healthBody.watchdog.learning_stalls).toEqual([sentence]);
    expect(healthBody.watchdog.ontology_freshness).toMatchObject({
      learning_loop: true,
      starved: true,
      learning_loop_reason: 'sector_gaps',
      sector_gaps: { n: 24, window_days: 45 },
    });
    expect(healthBody.watchdog.ontology_freshness?.sector_gaps).not.toHaveProperty('symbols');
    const agedLine = '2 earnings names have no sector. The oldest gap is 50.4 hours.';
    const agedHealth = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...payload,
        watchdog: {
          ...payload.watchdog,
          learning_stalls: [],
          ontology_freshness: {
            ...ontologyFreshness,
            learning_loop: false,
            proposed: 4,
            sector_gaps: {
              n: 2,
              window_days: 45,
              symbols: ['ZZQZ'],
              oldest_at: '2026-12-01T16:00:00+00:00',
              oldest_age_hours: 50.4,
              line: agedLine,
            },
          },
        },
      }),
    );
    const agedBody = await agedHealth.json() as {
      ok: boolean;
      watchdog: {
        ontology_freshness: {
          sector_gaps?: { n: number; line?: string; symbols?: string[]; oldest_age_hours?: number };
        } | null;
      };
    };
    expect(agedBody.ok).toBe(true);
    expect(agedBody.watchdog.ontology_freshness?.sector_gaps).toEqual({
      n: 2,
      window_days: 45,
      oldest_at: '2026-12-01T16:00:00+00:00',
      oldest_age_hours: 50.4,
      line: agedLine,
    });
    expect(agedBody.watchdog.ontology_freshness?.sector_gaps).not.toHaveProperty('symbols');
    const desk = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env(readerEnv),
      async () => payload,
    );
    expect(desk.status).toBe(200);
    const deskBody = await desk.json() as {
      watchdog: {
        learning_stalls: string[] | null;
        ontology_freshness: {
          learning_loop?: boolean;
          starved: boolean;
          learning_loop_reason?: string | null;
          sector_gaps?: { n: number; window_days: number; symbols?: string[] };
        } | null;
      };
    };
    expect(deskBody.watchdog.ontology_freshness).toMatchObject({
      learning_loop: true,
      starved: true,
      learning_loop_reason: 'sector_gaps',
      sector_gaps: { n: 24, window_days: 45 },
    });
    expect(deskBody.watchdog.ontology_freshness?.sector_gaps).not.toHaveProperty('symbols');
    expect(deskBody.watchdog.learning_stalls).toEqual([sentence]);
  });

  test('a quiet grind with no sector gaps says the last pass proposed nothing', async () => {
    const sentence = 'Ontology grind is starved: the last pass proposed nothing new, and every recent earnings name already has a sector. Notes are still arriving.';
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        watchdog: {
          ...emptyLedgerWatchdog(),
          available: true,
          learning_stalls: [],
          ontology_freshness: {
            last_first_seen_at: '2026-11-24T00:00:00.000Z',
            last_seen_at: '2026-11-24T00:00:00.000Z',
            newest_evidence_at: '2026-11-30T16:00:00.000Z',
            last_run_at: '2026-11-30T18:00:00.000Z',
            evidence_through: '2026-11-30T16:00:00.000Z',
            considered: 266,
            proposed: 0,
            skipped: 266,
            lag_hours: 0.2,
            lagging: false,
            created_7d: 0,
            pending: 0,
            starved: true,
            learning_loop: true,
            learning_loop_reason: 'no_new_keys',
            sector_gaps: { n: 0, window_days: 45 },
          },
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      watchdog: {
        learning_loop_stalled: boolean;
        learning_stalls: string[];
        ontology_freshness: { learning_loop_reason?: string | null; sector_gaps?: { n: number } } | null;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.watchdog.learning_loop_stalled).toBe(true);
    expect(body.watchdog.learning_stalls).toEqual([sentence]);
    expect(body.watchdog.ontology_freshness).toMatchObject({
      learning_loop_reason: 'no_new_keys',
      sector_gaps: { n: 0 },
    });
  });

  test('market skill is on the health learning block and does not change ok', async () => {
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        scorecard: {
          stewards: [],
          weekly: [],
          trend: [],
          theses: [],
          forecast: [
            {
              steward: 'oddsborne', decision: 'all', thesis_id: null, all_theses: true,
              n: 75, brier: 0.209, market_brier: 0.215, brier_gap: -0.006, skill: 0.03,
              thin: false, excluded_no_book: 0,
            },
            {
              steward: 'oddsborne', decision: 'skip', thesis_id: null, all_theses: true,
              n: 69, brier: 0.216, market_brier: 0.215, brier_gap: 0.001, skill: -0.005,
              thin: false, excluded_no_book: 0,
            },
            {
              steward: 'oddsborne', decision: 'enter', thesis_id: null, all_theses: true,
              n: 6, brier: 0.12, market_brier: 0.22, brier_gap: -0.1, skill: 0.43,
              thin: true, excluded_no_book: 0,
            },
          ],
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as { ok: boolean; learning: { forecast?: string } };
    expect(body.ok).toBe(true);
    expect(body.learning.forecast).toContain("ODDSBORNE's odds vs the market's: better than the market (75 settled)");
    expect(body.learning.forecast).toContain('Worse than the market on bets it passed up (69)');
    expect(body.learning.forecast).toContain('too few to trust');
  });

  test('retired stewards are 0 on /api/health and the forecast names an active seat', async () => {
    const team = fallbackTeam();
    const response = await handleDeskApi(
      new Request('https://desk.test/api/health'),
      env(readerEnv),
      async () => ({
        ...liveSample,
        team: {
          ...team,
          agents: team.agents.map((row) => (
            row.slug === 'oddsborne' || row.slug === 'bandit' ? { ...row, status: 'retired' } : row
          )),
        },
        scorecard: {
          stewards: [],
          weekly: [],
          trend: [],
          theses: [],
          gates: [],
          forecast: [
            {
              steward: 'oddsborne', decision: 'all', thesis_id: null, all_theses: true,
              n: 75, brier: 0.209, market_brier: 0.215, brier_gap: -0.006, skill: 0.03,
              thin: false, excluded_no_book: 0,
            },
            {
              steward: 'quantanamo', decision: 'all', thesis_id: null, all_theses: true,
              n: 8, brier: 0.18, market_brier: 0.22, brier_gap: -0.04, skill: 0.18,
              thin: false, excluded_no_book: 0,
            },
          ],
        },
        watchdog: {
          ...emptyLedgerWatchdog(),
          available: true,
          learning_gaps: { quantanamo: 1, oddsborne: 2, bandit: 4 },
          unscoreable_decisions: { quantanamo: 0, oddsborne: 1, bandit: 3 },
        },
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json() as {
      ok: boolean;
      learning: { forecast?: string };
      watchdog: {
        learning_gaps: { quantanamo: number; oddsborne: number; bandit: number };
        unscoreable_decisions: { quantanamo: number; oddsborne: number; bandit: number };
      };
    };
    expect(body.ok).toBe(true);
    expect(body.watchdog.learning_gaps).toEqual({ quantanamo: 1, oddsborne: 0, bandit: 0 });
    expect(body.watchdog.unscoreable_decisions).toEqual({ quantanamo: 0, oddsborne: 0, bandit: 0 });
    expect(body.learning.forecast).toContain("QUANTANAMO's odds vs the market's");
    expect(body.learning.forecast).not.toContain('ODDSBORNE');
  });

  test('publish ingest is gone', async () => {
    const put = await handleDeskApi(
      new Request('https://desk.test/internal/snapshot', {
        method: 'PUT',
        headers: { authorization: 'Bearer anything', 'content-type': 'application/json' },
        body: JSON.stringify(liveSample),
      }),
      env(readerEnv),
      async () => liveSample,
    );
    expect(put.status).toBe(405);
    expect(await put.json()).toEqual({ error: 'Method not allowed' });
  });

  test('retired desk paths redirect', () => {
    expect(redirectFor('/leaderboard')).toBe('/');
    expect(redirectFor('/board')).toBe('/');
    expect(redirectFor('/ranks')).toBe('/');
    expect(redirectFor('/book')).toBeNull();
    expect(redirectFor('/catalysts')).toBe('/events');
    expect(redirectFor('/ontology')).toBe('/book');
    expect(redirectFor('/theses')).toBe('/book');
    expect(redirectFor('/books')).toBe('/book');
    expect(redirectFor('/mates')).toBe('/team');
    expect(redirectFor('/risk')).toBe('/book');
    expect(redirectFor('/runs')).toBe('/book');
  });
});

describe('public desk reader credentials', () => {
  test('accepts only desk_public_reader JWTs with a publishable apikey', () => {
    expect(jwtRole(fakeJwt('desk_public_reader'))).toBe('desk_public_reader');
    expect(jwtRole(fakeJwt('service_role'))).toBe('service_role');
    expect(liveReaderReady(readerEnv)).toBe(true);
    expect(liveReaderReady({
      ...readerEnv,
      DESK_READER_JWT: fakeJwt('service_role'),
    })).toBe(false);
    expect(liveReaderReady({
      ...readerEnv,
      DESK_READER_APIKEY: 'sb_secret_nope',
    })).toBe(false);
  });

  test('live load uses one /bundle request, not per-table PostgREST', async () => {
    const source = await Bun.file(new URL('./desk-live.ts', import.meta.url)).text();
    expect(source).toContain('/bundle/public');
    expect(source).toContain("response.status === 404");
    expect(source).toContain('assemblePublicDeskFromRestBag');
    expect(source).toContain('beliefs: asJsonRows(bag.beliefs)');
    expect(source).toContain('lessons: asJsonRows(bag.lessons)');
    expect(source).toContain('tests: asJsonRows(bag.tests)');
    expect(source).toContain('artifacts: asJsonRows(bag.artifacts)');
    expect(source).toContain('cycles: asJsonRows(bag.cycles)');
    expect(source).toContain('scenarios: asJsonRows(bag.scenarios)');
    expect(source).toContain('candidates: asJsonRows(bag.candidates)');
    expect(source).toContain('pnl_start: asObjectRow(bag.pm?.pnl_start)');
    expect(source).toContain('pnl_start: asObjectRow(bag.meme?.pnl_start)');
    expect(source).not.toContain('assembleDeskFromRestBag');
    expect(source).toContain('readBoundedJson');
    expect(source).toContain('LIVE_CACHE_MS = PUBLIC_LIVE_INTERVAL_MS');
    expect(source).toContain('JSON.stringify(published)');
    expect(source).not.toContain('await response.json()');
    expect(source).not.toContain('/rest/v1/');
    const fn = await Bun.file(new URL('../../../supabase/functions/desk-public-rest/index.ts', import.meta.url)).text();
    expect(fn).toContain("path === '/bundle/public'");
    expect(fn).toContain("path === '/bundle'");
    expect(fn).toContain('handleBundle');
    expect(fn).toContain("mode === 'public'");
    expect(fn).toContain("'candidates'");
    expect(fn).toContain('status=eq.pending');
    expect(fn).toContain('PUBLIC_CANDIDATE_FETCH = 72');
    expect(fn).toContain('PUBLIC_PNL_LIMIT = 28');
    expect(fn).toContain('PUBLIC_NOTE_LIMIT = 24');
    expect(fn).toContain('PUBLIC_NOTE_BODY = 200');
    expect(fn).toContain('PUBLIC_ACCOUNT_LIMIT = 56');
    expect(fn).toContain('PUBLIC_TEXT = 220');
    expect(fn).toContain('latest.length < PUBLIC_ACCOUNT_LIMIT');
    expect(fn).toContain("clipRows(asRows(body.beliefs), 'rationale', PUBLIC_TEXT)");
    expect(fn).toContain("clipRows(asRows(body.lessons), 'summary', PUBLIC_TEXT)");
    expect(fn).toContain('status=eq.pending&order=candidate_type.asc,score.desc,source_count.desc,id.desc&limit=${PUBLIC_CANDIDATE_FETCH}');
    expect(fn).toContain('candidate_type.asc,status.asc,score.desc,source_count.desc,id.desc&limit=200');
    expect(fn).toContain("const PM_PNL_PUBLIC_COLS = 'id,account_key,as_of,realized,unrealized,fees,cash,equity'");
    expect(fn).toContain("const MEME_PNL_PUBLIC_COLS = 'id,account_key,as_of,realized,unrealized,fees,cash_sol,equity_sol'");
    expect(fn).toContain('order=as_of.desc,id.desc&limit=${limit}');
    expect(fn).toContain('order=as_of.asc,id.asc&limit=1');
    expect(fn).toContain('attachPnlStart');
    expect(fn).toContain('pnl_start: pmPnl.pnl_start');
    expect(fn).toContain('pnl_start: memePnl.pnl_start');
    expect(fn).not.toContain('order=as_of.desc&limit=${PUBLIC_PNL_LIMIT}');
    expect(fn).toContain('closed_at,invalidation_price,invalidation_note,untagged:meta->>untagged&order=updated_at.desc&limit=200');
    expect(fn).toContain("['summary', 'v_ledger_watchdog?select=*']");
    expect(fn).toContain('retired_at,created_at');
    expect(fn).toContain('desk_lessons_retired_at_absent');
    expect(fn).toContain('LESSONS_BEFORE_RETIREMENT_QUERY');
    expect(fn).toContain("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
    expect(fn).toContain('Authorization: `Bearer ${serviceKey}`');
    expect(fn).toContain("'v_decision_brier_vs_market'");
    expect(fn).toContain("'v_gate_report'");
    expect(fn).toContain("['forecast', 'v_decision_brier_vs_market?");
    expect(fn).toContain('      watchdog,\n');
    expect(fn).not.toContain('source_count=gte.2');
    expect(fn).toContain('id.desc&limit=200');
    expect(fn).toContain("req.method !== 'GET'");
    expect(fn).toContain("status: 405");
    expect(fn).toContain("'belief_updates'");
    expect(fn).toContain("'active_playbook_rules'");
    expect(fn).toContain('loadBeliefRows');
    expect(fn).toContain("'beliefs'");
    expect(fn).toContain("'lessons'");
    expect(fn).toContain('position_episodes?select=');
    expect(fn).toContain('next_review_at,thesis_id,invalidation_price,invalidation_note,untagged:meta->>untagged');
    expect(fn).toContain('thesis_text,invalidation_price,invalidation_note,untagged:meta->>untagged');
    expect(fn).toMatch(/PUBLIC_KEYS = new Set\(\[[^\]]*['"]beliefs['"]/);
    expect(fn).toMatch(/PUBLIC_KEYS = new Set\(\[[^\]]*['"]lessons['"]/s);
    expect(fn).toMatch(/PUBLIC_KEYS = new Set\(\[[^\]]*['"]tests['"]/s);
    expect(fn).toMatch(/PUBLIC_KEYS = new Set\(\[[^\]]*['"]artifacts['"]/s);
    expect(fn).toContain('PUBLIC_TEST_QUERY');
    expect(fn).toContain('PUBLIC_SUMMARY_QUERY');
    expect(fn).not.toContain('artifact_kind=in.(summary_json,equity_curve,chart_svg,price_source)');
    expect(fn).toContain('projectPublicTests');
    expect(fn).toContain('slimPublicArtifacts');
    expect(fn).not.toContain('params_json&order=tested_at.desc.nullslast');
    expect(fn).toContain('not_allowed');
    expect(fn).not.toContain("key === 'beliefs'");
    const api = await Bun.file(new URL('./desk-api.ts', import.meta.url)).text();
    expect(api).toContain('assembleDeskBookHealth');
    expect(api).toContain('assembleLearningPulse');
    expect(api).toContain('learningPulseSummary');
    expect(api).toContain('waitUntil');
    expect(api).not.toContain('.clone().json()');
    expect(api).not.toContain('served.clone()');
  });

  test('wrangler config has no KV snapshot binding', async () => {
    const wrangler = await Bun.file(new URL('../wrangler.jsonc', import.meta.url)).text();
    expect(wrangler).not.toContain('kv_namespaces');
    expect(wrangler).not.toContain('DESK_SNAPSHOT');
    expect(wrangler).not.toContain('DESK_PUBLISH_TOKEN');
    expect(wrangler).not.toContain('"secrets"');
    expect(wrangler).toContain('DESK_READER_APIKEY');
    expect(wrangler).toContain('DESK_READER_JWT');
  });

  test('the watchdog names a sector gap and a quiet grind always has a sentence', async () => {
    const schema = await Bun.file(new URL('../../../supabase/schemas/109_ontology_sector_gap_watchdog.sql', import.meta.url)).text();
    const migration = await Bun.file(new URL('../../../supabase/migrations/20261130184500_ontology_sector_gap_watchdog.sql', import.meta.url)).text();
    expect(migration).toBe(schema);
    expect(schema).toContain('private.watchdog_sector_gaps()');
    expect(schema).toContain("public.symbol_sector_gaps('{}'::jsonb)");
    expect(schema).toContain("'learning_loop_reason'");
    expect(schema).toContain("when coalesce(p_gap_n, 0) > 0 then 'sector_gaps'");
    expect(schema).toContain("when p_proposed = 0 then 'no_new_keys'");
    expect(schema).toContain('Ontology grind is starved:');
    expect(schema).toContain('Fill them from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.');
    expect(schema).toContain("core.ontology_freshness->>'learning_loop_line'");
    expect(schema).toContain('and a.status = \'retired\'');
    expect(schema).toContain("'learning_stalls', coalesce(v_stalls, '[]'::jsonb)");
    expect(schema).toContain("'sector_gaps', coalesce(v_gaps, jsonb_build_object('n', 0, 'window_days', 45))");
    expect(schema).toContain('with (security_invoker = true)');
    expect(schema).toContain("set search_path = ''");
    expect(schema).not.toContain('grant select on table public.symbol_sectors');
    expect(schema).not.toContain('grant execute on function public.symbol_sector_gaps(jsonb) to desk_public_reader');
    const grants = [...schema.matchAll(/^grant\b[^;]*;/gim)].map((match) => match[0]);
    for (const grant of grants) {
      expect(grant).not.toMatch(/oddsborne_worker|bandit_worker|\banon\b/);
      if (/symbol_sectors|symbol_sector_gaps/.test(grant)) {
        expect(grant).not.toContain('desk_public_reader');
      }
    }
    expect(schema).toContain('revoke all on table public.symbol_sectors from desk_public_reader');
    expect(schema).toContain('revoke usage on schema private from desk_public_reader');
  });

  test('service_role on the public Worker is refused with an error', async () => {
    let liveCalls = 0;
    const response = await handleDeskApi(
      new Request('https://desk.test/api/desk'),
      env({
        ...readerEnv,
        DESK_READER_JWT: fakeJwt('service_role'),
      }),
      async () => {
        liveCalls += 1;
        return liveSample;
      },
    );
    expect(liveCalls).toBe(0);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Desk ledger unavailable' });
  });
});
