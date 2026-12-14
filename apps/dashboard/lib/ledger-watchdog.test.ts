import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { assembleDeskBookHealth, deskHealthSummary } from './desk-book-health';
import {
  addFlagsLineVsCost,
  breachDecidesAtOpen,
  emptyLedgerWatchdog,
  escalatedBreachSentence,
  exposureLine,
  learningGapHoldingId,
  cameBackLine,
  earningsSheetStaleLine,
  lessonCompounding,
  mapLedgerWatchdog,
  survivedUnboundLine,
  ontologyFreshnessLine,
  agingLessonsLine,
  needsDispositionLine,
  readyToFoldLine,
  replayActionableBreachChecks,
  researchIdSequenceLine,
  repeatsNeedVerdictLine,
  ruleNotTakingIsAlarm,
  ruleNotTakingLead,
  ruleNotTakingStatusLine,
  unnamedPassReversals,
  watchdogHealthSummary,
} from './ledger-watchdog';
import type { DeskPayload } from './ledger-types';
import { assembleStewardBooks, checkText } from './steward-books';

describe('ledger watchdog', () => {
  test('missing views serve an unavailable, zeroed payload', () => {
    expect(mapLedgerWatchdog(undefined)).toEqual(emptyLedgerWatchdog());
    expect(mapLedgerWatchdog({ summary: [] }).available).toBe(false);
  });

  test('maps counts and lists; breaches and missing lots become health alerts', () => {
    const watchdog = mapLedgerWatchdog({
      summary: [{
        checked_at: '2026-09-26T18:00:00Z', invalidation_breaches: '1', breaches_actionable: 1,
        breaches_review_at_open: 0, lots_missing_invalidation: 1, integrity_issues: 2, integrity_errors: 0,
        integrity: { open_lot_without_thesis: 2 }, open_lots: 4,
      }],
      breaches: [{
        steward: 'bandit', lot_table: 'meme_positions', lot_id: 'x', instrument: 'YAP', unit: 'SOL',
        invalidation_price: '0.00002', mark: 0.000019, mark_at: '2026-09-26T17:59:00Z', action_hint: 'exit_full_lot',
      }],
      missing: [{ steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'y', instrument: 'nfl yes', unit: 'USD' }],
    });
    expect(watchdog.available).toBe(true);
    expect(watchdog.learning_gaps).toEqual({ quantanamo: 0, oddsborne: 0, bandit: 0 });
    expect(watchdog.unscoreable_decisions).toEqual({ quantanamo: 0, oddsborne: 0, bandit: 0 });
    expect(watchdog.learning_gap_lots).toEqual([]);
    expect(watchdog.invalidation_breaches).toBe(1);
    expect(watchdog.breaches[0]).toMatchObject({ unit: 'SOL', invalidation_price: 0.00002, mark: 0.000019 });
    expect(watchdogHealthSummary(watchdog)).toMatchObject({
      watchdog_available: true, invalidation_breaches: 1, lots_missing_invalidation: 1, integrity_issues: 2,
    });
    const health = assembleDeskBookHealth({ watchdog } as unknown as DeskPayload, Date.parse('2026-09-26T18:00:00Z'));
    expect(health.alerts.map((alert) => alert.kind)).toEqual(['invalidation_breach', 'missing_invalidation']);
    expect(health.alerts[0]?.detail).toContain('0.00001900 SOL');
    expect(deskHealthSummary(health)).toMatchObject({ invalidation_breaches: 1, lots_missing_invalidation: 1 });
  });

  test('exposure: per-steward open risk vs the 10% budget from the watchdog summary, in order', () => {
    const watchdog = mapLedgerWatchdog({
      summary: [{
        checked_at: '2026-09-26T22:00:00Z', open_lots: 3, exposure_over_budget: 1,
        exposure: {
          bandit: { unit: 'SOL', open_risk: 0, risk_budget: 0.180319, used_share: 0, headroom: 0.180319 },
          quantanamo: { unit: 'USD', open_risk: '654.354', risk_budget: '550.065', used_share: '0.119', headroom: '-104.289' },
          oddsborne: { unit: 'USD', open_risk: 0, risk_budget: 27.687, used_share: 0, headroom: 27.687 },
        },
      }],
    });
    expect(watchdog.exposure.map((row) => row.steward)).toEqual(['quantanamo', 'oddsborne', 'bandit']);
    expect(watchdog.exposure[0]).toMatchObject({ over: true, open_risk: 654.354, risk_budget: 550.065 });
    expect(exposureLine(watchdog.exposure[0]!)).toBe('risk $654 / $550 budget');
    expect(exposureLine(watchdog.exposure[2]!)).toBe('risk 0.000 SOL / 0.180 SOL budget');
    expect(watchdog.exposure[1]?.over).toBe(false);
    expect(watchdogHealthSummary(watchdog).exposure_over_budget).toBe(1);
    expect(mapLedgerWatchdog({ summary: [{ open_lots: 0 }] }).exposure).toEqual([]);
  });

  test('learning gaps are a per-steward count, not a trading alert', () => {
    const watchdog = mapLedgerWatchdog({
      summary: [{
        checked_at: '2026-10-05T17:00:00Z',
        invalidation_breaches: 0,
        integrity_issues: 0,
        learning_gaps: {
          quantanamo: 1,
          oddsborne: 2,
          bandit: 0,
          lots: [
            { steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'pm-1' },
            { steward: 'quantanamo', lot_table: 'position_episodes', lot_id: 'eq-1' },
            { steward: 'nope', lot_table: 'pm_positions', lot_id: 'skip' },
          ],
        },
      }],
    });
    expect(watchdog.learning_gaps).toEqual({ quantanamo: 1, oddsborne: 2, bandit: 0 });
    expect(watchdog.learning_gap_lots.map((row) => learningGapHoldingId(row.lot_table, row.lot_id)))
      .toEqual(['pm:pm-1', 'eq-closed:eq-1']);
    expect(watchdog.integrity_issues).toBe(0);
    expect(watchdogHealthSummary(watchdog).learning_gaps).toEqual(watchdog.learning_gaps);
    expect(watchdogHealthSummary(watchdog).unscoreable_decisions).toEqual(watchdog.unscoreable_decisions);
    expect(watchdog.stale_queued_tests).toBeNull();
    expect(watchdog.unlinked_named_lessons).toBeNull();
    const gaps = mapLedgerWatchdog({ summary: [{ equity_implied_move_gaps: 2, open_lots: 3 }] });
    expect(gaps.equity_implied_move_gaps).toBe(2);
    expect(watchdogHealthSummary(gaps).equity_implied_move_gaps).toBe(2);
    expect(mapLedgerWatchdog({ summary: [{ open_lots: 1 }] }).equity_implied_move_gaps).toBe(0);
    const health = assembleDeskBookHealth({ watchdog } as unknown as DeskPayload, Date.parse('2026-10-05T17:00:00Z'));
    expect(health.alerts).toEqual([]);
    expect(health.integrity_issues).toBe(0);
  });

  test('the learning-loop view is a grace window, not an integrity breach', () => {
    const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/49_learning_loop_gaps.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261005173759_learning_loop_gaps.sql'), 'utf8')).toBe(sql);
    expect(sql).toContain('create or replace view public.v_learning_loop_gaps\nwith (security_invoker = true)');
    expect(sql).toContain("interval '18 hours'");
    expect(sql).toContain("interval '7 days'");
    expect(sql).toContain("coalesce(b.meta->>'kind', '') <> 'outcome_rescore'");
    expect(sql).toContain('l.created_at > c.closed_at');
    expect(sql).toContain('nullif(btrim(pe.thesis_id), \'\') is not null');
    expect(sql).toContain('as learning_gaps');
    const gaps = readFileSync(join(import.meta.dir, '../../../supabase/schemas/81_equity_implied_move_gaps.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261019193000_equity_implied_move_gaps.sql'), 'utf8')).toBe(gaps);
    expect(gaps).toContain('as equity_implied_move_gaps');
    expect(gaps).toContain('public.equity_implied_move_is_gap');
    expect(gaps).toContain("time '09:30'");
    expect(gaps).toContain("time '20:00'");
    expect(gaps).toContain("pe.status = 'open'");
    expect(gaps).toContain('security invoker');
    const skips = readFileSync(join(import.meta.dir, '../../../supabase/schemas/56_decision_skip_scoring.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261006173751_decision_skip_scoring.sql'), 'utf8')).toBe(skips);
    expect(skips).toContain('as unscoreable_decisions');
    expect(skips).toContain('public.decision_is_scoreable');
    expect(skips).toContain('to authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker, service_role');
    expect(skips).toContain("nth_equity_session_close(c.decided_at, 5)");
    expect(skips).toContain("interval '4 hours'");
    expect(skips).toContain('refusal:unscoreable:');
    expect(skips).toContain('security invoker');
    expect(skips).toContain("meta->>'superseded'");
    expect(skips).not.toMatch(/delete from public\.decision_candidates/);
    expect(sql).toContain('from public.v_ledger_integrity');
    expect(sql).not.toContain("'learning_loop_gap'");
    expect(sql.match(/position_episodes|pm_positions|meme_positions/g)?.length).toBeGreaterThanOrEqual(6);
  });

  test('a missing stall column stays unknown, and a present count is not a trading alert', () => {
    const absent = mapLedgerWatchdog({ summary: [{ open_lots: 1 }] });
    expect(absent.stale_queued_tests).toBeNull();
    expect(absent.unlinked_named_lessons).toBeNull();
    expect(watchdogHealthSummary(absent)).toMatchObject({
      stale_queued_tests: null,
      unlinked_named_lessons: null,
    });

    const blank = mapLedgerWatchdog({
      summary: [{ open_lots: 1, stale_queued_tests: null, unlinked_named_lessons: '' }],
    });
    expect(blank.stale_queued_tests).toBeNull();
    expect(blank.unlinked_named_lessons).toBeNull();

    const incomplete = mapLedgerWatchdog({
      summary: [{ stale_queued_tests: { n: 1, quantanamo: 1, oddsborne: 0, bandit: 0 } }],
    });
    expect(incomplete.stale_queued_tests).toBeNull();

    const watchdog = mapLedgerWatchdog({
      summary: [{
        open_lots: 1,
        integrity_issues: 0,
        stale_queued_tests: {
          n: '18',
          quantanamo: 18,
          oddsborne: 0,
          bandit: 0,
          unknown: 0,
          theses: [
            { thesis_id: 'earnings_gap_structure', steward: 'quantanamo', n: 17 },
            { thesis_id: 'semis_photonics', n: '1' },
            { thesis_id: '', steward: 'quantanamo', n: 1 },
            { n: 3 },
          ],
        },
        unlinked_named_lessons: '2',
      }],
    });
    expect(watchdog.stale_queued_tests).toEqual({
      n: 18,
      quantanamo: 18,
      oddsborne: 0,
      bandit: 0,
      unknown: 0,
      theses: [
        { thesis_id: 'earnings_gap_structure', steward: 'quantanamo', n: 17 },
        { thesis_id: 'semis_photonics', steward: 'unknown', n: 1 },
      ],
    });
    expect(watchdog.unlinked_named_lessons).toBe(2);
    const health = watchdogHealthSummary(watchdog);
    expect(health.stale_queued_tests).toEqual(watchdog.stale_queued_tests);
    expect(health.stale_queued_tests).not.toBe(watchdog.stale_queued_tests);
    expect(health.unlinked_named_lessons).toBe(2);
    const book = assembleDeskBookHealth({ watchdog } as unknown as DeskPayload, Date.parse('2026-10-20T17:00:00Z'));
    expect(book.alerts).toEqual([]);
    expect(book.integrity_issues).toBe(0);
  });

  test('schema 83 matches its migration and names the stall without scoring tests', () => {
    const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/83_stale_queued_lesson_tests.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261020180000_stale_queued_lesson_tests.sql'), 'utf8')).toBe(sql);
    expect(sql).toContain('as stale_queued_tests');
    expect(sql).toContain('as unlinked_named_lessons');
    expect(sql).toContain("interval '7 days'");
    expect(sql).toContain('America/New_York');
    expect(sql).toContain('create or replace view public.v_open_lesson_tests\nwith (security_invoker = true)');
    expect(sql).toContain('create or replace view public.v_stale_queued_tests\nwith (security_invoker = true)');
    expect(sql).toContain('and l.test_id is null');
    expect(sql).not.toMatch(/update\s+public\.strategy_tests/i);
  });

  test('ontology freshness is a learning-loop count, not a breach', () => {
    const absent = mapLedgerWatchdog({ summary: [{ open_lots: 1 }] });
    expect(absent.ontology_freshness).toBeNull();
    expect(ontologyFreshnessLine(absent.ontology_freshness)).toBeNull();
    expect(watchdogHealthSummary(absent).ontology_freshness).toBeNull();

    const starved = mapLedgerWatchdog({
      summary: [{
        open_lots: 1,
        ontology_freshness: {
          last_first_seen_at: '2026-09-13 18:11:08.615362+00',
          created_7d: 0,
          pending: 0,
          starved: true,
        },
      }],
    });
    expect(starved.ontology_freshness).toEqual({
      last_first_seen_at: '2026-09-13 18:11:08.615362+00',
      last_seen_at: null,
      newest_evidence_at: null,
      lag_hours: null,
      lagging: false,
      created_7d: 0,
      pending: 0,
      starved: true,
    });
    expect(ontologyFreshnessLine(starved.ontology_freshness)).toBe(
      'Ontology last recorded a candidate on 13 Sep 2026.',
    );
    expect(watchdogHealthSummary(starved).ontology_freshness).toEqual(starved.ontology_freshness);
    expect(watchdogHealthSummary(starved).ontology_freshness).not.toBe(starved.ontology_freshness);

    const fresh = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: '2026-10-27T15:05:13.888Z',
          created_7d: '1',
          pending: 4,
          starved: false,
        },
      }],
    });
    expect(ontologyFreshnessLine(fresh.ontology_freshness)).toBe(
      'Ontology recorded 1 candidate in the last 7 days.',
    );
    expect(assembleDeskBookHealth({ watchdog: fresh } as unknown as DeskPayload, Date.parse('2026-10-27T17:25:00Z')).alerts).toEqual([]);

    const lagging = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: '2026-10-27 15:05:13+00',
          last_seen_at: '2026-10-27 15:05:13+00',
          newest_evidence_at: '2026-10-30 15:48:59+00',
          lag_hours: '72.7',
          lagging: true,
          created_7d: 1,
          pending: 0,
          starved: false,
        },
      }],
    });
    expect(lagging.ontology_freshness).toMatchObject({
      last_seen_at: '2026-10-27 15:05:13+00',
      newest_evidence_at: '2026-10-30 15:48:59+00',
      lag_hours: 72.7,
      lagging: true,
      pending: 0,
    });
    expect(ontologyFreshnessLine(lagging.ontology_freshness)).toBe(
      'Ontology candidates are 73 hours behind the newest bookmark or lesson.',
    );
    expect(watchdogHealthSummary(lagging).ontology_freshness?.lagging).toBe(true);

    const caughtUp = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: '2026-10-30 13:39:04+00',
          last_seen_at: '2026-10-30 13:39:04+00',
          newest_evidence_at: '2026-10-30 15:48:59+00',
          lag_hours: 2.2,
          lagging: false,
          created_7d: 12,
          pending: 12,
          starved: false,
        },
      }],
    });
    expect(ontologyFreshnessLine(caughtUp.ontology_freshness)).toBe(
      'Ontology recorded 12 candidates in the last 7 days.',
    );

    const quiet = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: '2026-10-30T00:32:29.675258+00:00',
          last_seen_at: '2026-10-30T23:26:33.782284+00:00',
          newest_evidence_at: '2026-11-02T16:45:49.773973+00:00',
          last_run_at: '2026-11-02T18:15:01.96345+00:00',
          evidence_through: '2026-11-02T16:45:49.773973+00:00',
          considered: 40,
          proposed: 0,
          skipped: 40,
          lag_hours: 0.2,
          lagging: false,
          created_7d: 28,
          pending: 24,
          starved: false,
        },
        learning_stalls: [
          'A test of earnings gap structure has been waiting 12 trading days. Lessons that depend on it still have no verdict.',
          '',
          4,
        ],
      }],
    });
    expect(quiet.ontology_freshness).toMatchObject({
      last_run_at: '2026-11-02T18:15:01.96345+00:00',
      proposed: 0,
      skipped: 40,
      lagging: false,
    });
    expect(ontologyFreshnessLine(quiet.ontology_freshness)).toBe(
      'The ontology proposer ran, and nothing new qualified.',
    );
    const starvedLoop = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: '2026-11-07T00:24:37.981222+00:00',
          last_seen_at: '2026-11-07T00:24:37.981222+00:00',
          newest_evidence_at: '2026-11-19T16:05:43.778819+00:00',
          last_run_at: '2026-11-19T18:15:02.128197+00:00',
          evidence_through: '2026-11-19T16:05:43.778819+00:00',
          considered: 243,
          proposed: 0,
          skipped: 243,
          lag_hours: 0.2,
          lagging: false,
          created_7d: 0,
          pending: 0,
          starved: true,
          learning_loop: true,
        },
      }],
    });
    expect(starvedLoop.ontology_freshness?.learning_loop).toBe(true);
    expect(ontologyFreshnessLine(starvedLoop.ontology_freshness)).toBe(
      'Ontology has gone more than 72 hours without a new candidate, and notes are still arriving.',
    );
    expect(watchdogHealthSummary(starvedLoop)).toMatchObject({
      learning_stalls: [
        'Ontology has gone more than 72 hours without a new candidate, and notes are still arriving.',
      ],
      learning_loop_stalled: true,
    });
    const sectorStarved = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          ...starvedLoop.ontology_freshness,
          learning_loop_reason: 'sector_gaps',
          sector_gaps: {
            n: 24,
            window_days: 45,
            symbols: ['MDB', 'ASAN', 'OKTA'],
          },
        },
        learning_stalls: [
          'Ontology grind is starved: 24 earnings names have no sector. Fill them from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.',
        ],
      }],
    });
    expect(sectorStarved.ontology_freshness?.sector_gaps).toEqual({
      n: 24,
      window_days: 45,
      symbols: ['ASAN', 'MDB', 'OKTA'],
    });
    expect(sectorStarved.ontology_freshness?.learning_loop_reason).toBe('sector_gaps');
    const sectorHealth = watchdogHealthSummary(sectorStarved);
    expect(sectorHealth.learning_loop_stalled).toBe(true);
    expect(sectorHealth.learning_stalls[0]).toContain('24 earnings names have no sector');
    expect(sectorHealth.ontology_freshness?.sector_gaps).toEqual({ n: 24, window_days: 45 });
    expect(sectorHealth.ontology_freshness?.sector_gaps).not.toHaveProperty('symbols');
    expect(ontologyFreshnessLine(sectorStarved.ontology_freshness)).toContain('24 earnings names have no sector');
    const aged = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: '2026-12-01T16:05:00.000Z',
          last_seen_at: '2026-12-03T16:05:00.000Z',
          newest_evidence_at: '2026-12-03T16:05:00.000Z',
          last_run_at: '2026-12-03T18:15:00.000Z',
          evidence_through: '2026-12-03T16:05:00.000Z',
          considered: 279,
          proposed: 4,
          skipped: 275,
          lag_hours: 0.2,
          lagging: false,
          created_7d: 4,
          pending: 4,
          starved: false,
          learning_loop: false,
          sector_gaps: {
            n: 2,
            window_days: 45,
            symbols: ['ZZQZ', 'AEO'],
            oldest_at: '2026-12-01T16:00:00+00:00',
            oldest_age_hours: 50.4,
            line: '2 earnings names have no sector. The oldest gap is 50.4 hours.',
          },
        },
      }],
    });
    expect(aged.ontology_freshness?.sector_gaps).toEqual({
      n: 2,
      window_days: 45,
      symbols: ['AEO', 'ZZQZ'],
      oldest_at: '2026-12-01T16:00:00+00:00',
      oldest_age_hours: 50.4,
      line: '2 earnings names have no sector. The oldest gap is 50.4 hours.',
    });
    const agedHealth = watchdogHealthSummary(aged);
    expect(agedHealth.ontology_freshness?.sector_gaps).toEqual({
      n: 2,
      window_days: 45,
      oldest_at: '2026-12-01T16:00:00+00:00',
      oldest_age_hours: 50.4,
      line: '2 earnings names have no sector. The oldest gap is 50.4 hours.',
    });
    expect(agedHealth.ontology_freshness?.sector_gaps).not.toHaveProperty('symbols');
    expect(ontologyFreshnessLine(aged.ontology_freshness)).toBe(
      '2 earnings names have no sector. The oldest gap is 50.4 hours.',
    );
    expect(agedHealth.watchdog_available).toBe(true);
    expect(assembleDeskBookHealth(
      { watchdog: starvedLoop } as unknown as DeskPayload,
      Date.parse('2026-11-19T18:20:00Z'),
    ).alerts).toEqual([]);
    expect(quiet.learning_stalls).toEqual([
      'A test of earnings gap structure has been waiting 12 trading days. Lessons that depend on it still have no verdict.',
    ]);
    expect(watchdogHealthSummary(quiet)).toMatchObject({
      learning_stalls: quiet.learning_stalls,
      learning_loop_stalled: true,
    });
    const missed = mapLedgerWatchdog({
      summary: [{
        ontology_freshness: {
          last_first_seen_at: null,
          last_seen_at: null,
          newest_evidence_at: '2026-11-02T16:45:49.773973+00:00',
          last_run_at: null,
          evidence_through: null,
          considered: null,
          proposed: null,
          skipped: null,
          lag_hours: null,
          lagging: true,
          created_7d: 0,
          pending: 0,
          starved: true,
        },
      }],
    });
    expect(ontologyFreshnessLine(missed.ontology_freshness)).toBe(
      'The ontology proposer has not run.',
    );

    const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/88_ontology_candidate_freshness.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261027180000_ontology_candidate_freshness.sql'), 'utf8')).toBe(sql);
    expect(sql).toContain('as ontology_freshness');
    expect(sql).toContain('private.propose_ontology_candidates');
    expect(sql).toContain('private.reject_junk_ontology_candidates');
    expect(sql).toContain("timestamptz '2026-09-13 00:00:00+00'");
    expect(sql).toContain('security invoker');
    expect(sql).toContain('security definer');
    expect(sql).not.toMatch(/grant execute on function public\.propose_ontology_candidates[\s\S]*to anon/);

    const refresh = readFileSync(join(import.meta.dir, '../../../supabase/schemas/89_ontology_candidate_refresh.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261030180000_ontology_candidate_refresh.sql'), 'utf8')).toBe(refresh);
    expect(refresh).toContain("interval '36 hours'");
    expect(refresh).toContain("interval '14 days'");
    expect(refresh).toContain('s.n_src >= 2');
    expect(refresh).toContain("'unscoped:' || bookmark_themed.symbol");
    expect(refresh).toContain('lesson_prose');
    expect(refresh).toContain("('TP')");
    expect(refresh).toContain("cron.schedule(");
    expect(refresh).toContain("'propose_ontology_candidates'");
    expect(refresh).toContain("'15 */6 * * *'");
    expect(refresh).not.toMatch(/where c\.id = any\(v_ids\)\s+and c\.status = 'pending'/);
    expect(refresh).not.toMatch(/grant execute on function public\.propose_ontology_candidates[\s\S]*to anon/);

    const quietDir = join(import.meta.dir, '../../../supabase/migrations');
    const quietNames = readdirSync(quietDir).filter((name) => name.endsWith('_ontology_candidate_quiet.sql'));
    expect(quietNames).toEqual([quietNames[0]]);
    const quietSql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/90_ontology_candidate_quiet.sql'), 'utf8');
    expect(readFileSync(join(quietDir, quietNames[0]!), 'utf8')).toBe(quietSql);
    expect(quietSql).toContain('n_earn >= 2 or s.recent_themed');
    expect(quietSql).toContain("theme_id = 'earnings_events'");
    expect(quietSql).toContain('reported|prints?|beats?|miss(?:ed)?|gaps?|reports?');
    expect(quietSql).toContain('\\m(hold|holding|held|chase|chasing)\\M');
    expect(quietSql).toContain("'QQQ'");
    expect(quietSql).toContain("'SPY'");
    expect(quietSql).toContain("'SMH'");
    expect(quietSql).toContain("'IWM'");
    expect(quietSql).toContain("'XLK'");
    expect(quietSql).toContain('open_equity');
    expect(quietSql).toContain(') + 2');
    expect(quietSql).toContain("when public.ontology_candidates.status = 'rejected' then 'pending'");
    expect(quietSql).toContain("status in ('pending', 'rejected')");
    expect(quietSql).not.toContain('cron.schedule');
    expect(quietSql).not.toContain('desk_public_reader');
    expect(quietSql).not.toContain('grant execute');
    expect(quietSql).not.toMatch(/to oddsborne_worker/);
    expect(quietSql).not.toMatch(/to bandit_worker/);

    const lessonScoreDir = join(import.meta.dir, '../../../supabase/migrations');
    const lessonScoreNames = readdirSync(lessonScoreDir).filter((name) => name.endsWith('_quiet_lesson_score_earnings.sql'));
    expect(lessonScoreNames).toEqual([lessonScoreNames[0]]);
    const lessonScoreSql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/96_quiet_lesson_score_earnings.sql'), 'utf8');
    expect(readFileSync(join(lessonScoreDir, lessonScoreNames[0]!), 'utf8')).toBe(lessonScoreSql);
    expect(lessonScoreSql).toContain("and th.id is distinct from 'earnings_events'");
    expect(lessonScoreSql).toContain("where r.theme_id is distinct from 'earnings_events'");
    expect(lessonScoreSql).toContain('from bookmark_themed');
    expect(lessonScoreSql).toContain('Score 0; ticker only mentioned in lesson write-up text, not a real earnings_events candidate (known lesson-text leak).');
    expect(lessonScoreSql).toContain("and c.status = 'pending'");
    expect(lessonScoreSql).toContain("and c.score = 0");
    expect(lessonScoreSql).toContain("coalesce(c.sample_context->>'source', '') = 'research_lesson'");
    expect(lessonScoreSql).toContain("e.source_type is distinct from 'research_lesson'");
    expect(lessonScoreSql).not.toContain('n_earn >= 2 or s.recent_themed');
    expect(lessonScoreSql).not.toContain('cron.schedule');
    expect(lessonScoreSql).not.toContain('grant execute');
    expect(lessonScoreSql).not.toMatch(/update public\.ontology_candidates c\s+set[\s\S]*where c\.status = 'promoted'/);

    const stall = readFileSync(join(import.meta.dir, '../../../supabase/schemas/91_learning_loop_stall.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261102184327_learning_loop_stall.sql'), 'utf8')).toBe(stall);
    expect(stall).toContain(') >= 5');
    expect(stall).toContain('us_equity_market_calendar');
    expect(stall).toContain('as learning_stalls');
    expect(stall).toContain('ontology_proposer_runs');
    expect(stall).toContain("interval '8 hours'");
    expect(stall).toContain("'learning_stalls', coalesce(v_stalls, '[]'::jsonb)");
    expect(stall).not.toContain("p_tested_at <= p_at - interval '7 days'");
    expect(stall).not.toContain('placeholder will be replaced');
    const narrow = readFileSync(join(import.meta.dir, '../../../supabase/schemas/92_ontology_proposer_narrow.sql'), 'utf8');
    expect(readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261102191934_ontology_proposer_narrow.sql'), 'utf8')).toBe(narrow);
    expect(narrow).toContain('from public, anon, desk_public_reader, oddsborne_worker, bandit_worker;');
    expect(narrow).not.toMatch(/\bgrant\b/i);
    expect(stall).not.toMatch(/update\s+public\.strategy_tests/i);
    expect(stall).not.toMatch(/update\s+public\.research_lessons/i);
    expect(stall).not.toContain('select private.propose_ontology_candidates()');
  });
});

describe('session-aware equity breaches (CODA, 2026-10-06)', () => {
  const coda = {
    steward: 'quantanamo', lot_table: 'position_episodes', lot_id: '63afd48b', instrument: 'CODA', unit: 'USD',
    invalidation_price: '10.35', mark: '10.31',
  };
  // 06:05 PT = 09:05 ET: QUANTANAMO's mark on CODA's thin premarket print.
  const premarket = { ...coda, mark_at: '2026-10-06T13:05:32.751992Z', action_hint: 'review_at_open', mark_session: 'pre' };
  const summary = {
    checked_at: '2026-10-06T13:06:00Z', invalidation_breaches: 1, breaches_actionable: 0, breaches_review_at_open: 1,
  };
  const nowMs = Date.parse('2026-10-06T13:06:00Z');
  const bookDesk = (watchdog: ReturnType<typeof mapLedgerWatchdog>): DeskPayload => {
    const partial = { watchdog, book: { names: [], observed_at: null }, positions: [], exposures: [], fills: [], intents: [] };
    // SAFETY: the Book and health assemblers read only these keys when every other book is empty.
    return partial as unknown as DeskPayload;
  };
  const healthOf = (watchdog: ReturnType<typeof mapLedgerWatchdog>) => assembleDeskBookHealth(bookDesk(watchdog), nowMs);

  test('a premarket print through the line decides at the open: never an actionable breach', () => {
    const watchdog = mapLedgerWatchdog({ summary: [summary], breaches: [premarket] });
    expect(watchdog.breaches[0]).toMatchObject({ mark_session: 'pre', action_hint: 'review_at_open', mark: 10.31 });
    expect(breachDecidesAtOpen(watchdog.breaches[0]!)).toBe(true);
    const health = healthOf(watchdog);
    expect(health.alerts.map((alert) => alert.kind)).toEqual(['invalidation_review_at_open']);
    expect(health.alerts[0]?.detail).toBe('premarket print $10.31 under exit $10.35 · decides at open');
    expect(checkText(health.alerts[0]!)).toBe('CODA: premarket print under its exit, decides at open');
    // Counts are the view's, unchanged: one breach, zero actionable, one review at open.
    expect(watchdogHealthSummary(watchdog)).toMatchObject({
      invalidation_breaches: 1, breaches_actionable: 0, breaches_review_at_open: 1,
    });
  });

  test('the Book line for it is quiet copy, not a red breach', () => {
    const watchdog = mapLedgerWatchdog({ summary: [summary], breaches: [premarket] });
    const books = assembleStewardBooks(bookDesk(watchdog), nowMs);
    const quantanamo = books.sections.find((section) => section.slug === 'quantanamo');
    expect(quantanamo?.checks).toEqual([{
      id: 'breach-position_episodes-63afd48b',
      text: 'CODA: premarket print under its exit, decides at open',
      tone: 'open',
    }]);
  });

  test('without mark_session (older view) the session is derived from mark_at in New York time', () => {
    const older = { ...coda, mark_at: premarket.mark_at, action_hint: premarket.action_hint };
    const watchdog = mapLedgerWatchdog({ summary: [summary], breaches: [older] });
    expect(watchdog.breaches[0]?.mark_session).toBe('pre');
    // Even if a stale view called it actionable, a premarket equity print still decides at the open.
    const mislabeled = mapLedgerWatchdog({ summary: [summary], breaches: [{ ...older, action_hint: 'exit_full_lot' }] });
    expect(breachDecidesAtOpen(mislabeled.breaches[0]!)).toBe(true);
    expect(healthOf(mislabeled).alerts[0]?.kind)
      .toBe('invalidation_review_at_open');
  });

  test('after-hours and closed prints get their own words', () => {
    const post = mapLedgerWatchdog({ summary: [summary], breaches: [{ ...coda, mark_at: '2026-10-05T23:21:33Z', action_hint: 'review_at_open' }] });
    expect(post.breaches[0]?.mark_session).toBe('post');
    expect(healthOf(post).alerts[0]?.detail)
      .toBe('after-hours print $10.31 under exit $10.35 · decides at open');
    const weekend = mapLedgerWatchdog({ summary: [summary], breaches: [{ ...coda, mark_at: '2026-10-10T15:00:00Z', action_hint: 'review_at_open' }] });
    expect(checkText(healthOf(weekend).alerts[0]!))
      .toBe('CODA: market-closed print under its exit, decides at open');
  });

  test('a regular-session print through the line stays an actionable, red breach', () => {
    const rth = { ...coda, mark: '10.30', mark_at: '2026-10-06T14:15:00Z', action_hint: 'exit_full_lot', mark_session: 'rth' };
    const watchdog = mapLedgerWatchdog({ summary: [{ ...summary, breaches_actionable: 1, breaches_review_at_open: 0 }], breaches: [rth] });
    expect(breachDecidesAtOpen(watchdog.breaches[0]!)).toBe(false);
    const health = healthOf(watchdog);
    expect(health.alerts[0]).toMatchObject({ kind: 'invalidation_breach', detail: 'mark $10.30 at/below inval $10.35' });
    const books = assembleStewardBooks(bookDesk(watchdog), nowMs);
    expect(books.sections.find((section) => section.slug === 'quantanamo')?.checks[0]).toMatchObject({
      text: 'CODA: price is at or below its exit', tone: 'breach',
    });
  });

  test('prediction markets and memes trade 24/7: any hour through the line is a breach, no session', () => {
    const watchdog = mapLedgerWatchdog({
      summary: [summary],
      breaches: [
        { steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'p', instrument: 'fed yes', unit: 'USD',
          invalidation_price: 0.4, mark: 0.38, mark_at: '2026-10-06T08:00:00Z', action_hint: 'exit_full_lot' },
        { steward: 'bandit', lot_table: 'meme_positions', lot_id: 'm', instrument: 'YAP', unit: 'SOL',
          invalidation_price: 0.00002, mark: 0.000019, mark_at: '2026-10-10T15:00:00Z', action_hint: 'exit_full_lot',
          mark_session: 'closed' },
      ],
    });
    expect(watchdog.breaches.map((row) => row.mark_session)).toEqual([null, null]);
    expect(watchdog.breaches.map(breachDecidesAtOpen)).toEqual([false, false]);
    expect(healthOf(watchdog).alerts.map((alert) => alert.kind))
      .toEqual(['invalidation_breach', 'invalidation_breach']);
  });

  test('every breach reader asks for mark_session', () => {
    const root = join(import.meta.dir, '../../..');
    const fn = readFileSync(join(root, 'supabase/functions/desk-public-rest/index.ts'), 'utf8');
    expect(fn).toContain('mark_age_minutes,action_hint,mark_session,first_seen_at,breach_age_minutes,check_count,escalated,escalation,sentence&order=mark_at.desc');
    expect(readFileSync(join(import.meta.dir, 'ledger.ts'), 'utf8')).toContain('mark_age_minutes, action_hint, mark_session');
  });
});

describe('10/8 NBIS and CODA breach replay', () => {
  // portfolio_exposure on 2026-10-08, account 7638. 13:49 was still above both lines.
  const nbis = [
    { at: '2026-10-08T13:49:09.625052Z', price: 229.145 },
    { at: '2026-10-08T13:53:02.278126Z', price: 227.72 },
    { at: '2026-10-08T16:44:06.973851Z', price: 226.59 },
  ];
  const coda = [
    { at: '2026-10-08T13:49:09.625052Z', price: 10.52 },
    { at: '2026-10-08T13:53:02.278126Z', price: 10.32 },
    { at: '2026-10-08T16:44:06.973851Z', price: 10.29 },
  ];

  test('the first regular-session print under the line is not an escalation', () => {
    const nbisFirst = replayActionableBreachChecks({
      line: 227.90, marks: nbis.slice(0, 2), instrument: 'NBIS',
    });
    const codaFirst = replayActionableBreachChecks({
      line: 10.35, marks: coda.slice(0, 2), instrument: 'CODA',
    });
    expect(nbisFirst).toMatchObject({
      checks: 1, escalated: false, escalation: null,
      first_seen_at: '2026-10-08T13:53:02.278126Z', sentence: null,
    });
    expect(codaFirst).toMatchObject({
      checks: 1, escalated: false, first_seen_at: '2026-10-08T13:53:02.278126Z',
    });
  });

  test('the second print still under the line escalates, for both lots', () => {
    const nbisSecond = replayActionableBreachChecks({ line: 227.90, marks: nbis, instrument: 'NBIS' });
    const codaSecond = replayActionableBreachChecks({ line: 10.35, marks: coda, instrument: 'CODA' });
    expect(nbisSecond).toMatchObject({
      checks: 2,
      escalated: true,
      escalation: 'next_check',
      first_seen_at: '2026-10-08T13:53:02.278126Z',
      second_seen_at: '2026-10-08T16:44:06.973851Z',
      breach_age_minutes: 171,
      sentence: 'NBIS has been under its exit line for 2h 51m — sell now',
    });
    expect(codaSecond).toMatchObject({
      checks: 2,
      escalated: true,
      escalation: 'next_check',
      breach_age_minutes: 171,
      sentence: 'CODA has been under its exit line for 2h 51m — sell now',
    });
    expect(escalatedBreachSentence('NBIS', 120)).toBe('NBIS has been under its exit line for 2h — sell now');
  });

  test('one print escalates only once it is 15 minutes old, and a premarket print is not a check', () => {
    const inside = replayActionableBreachChecks({
      line: 227.90,
      marks: nbis.slice(0, 2),
      instrument: 'NBIS',
      asOf: '2026-10-08T14:08:01.000Z',
    });
    expect(inside.escalated).toBe(false);
    const window = replayActionableBreachChecks({
      line: 227.90,
      marks: nbis.slice(0, 2),
      instrument: 'NBIS',
      asOf: '2026-10-08T14:08:02.278126Z',
    });
    expect(window).toMatchObject({ checks: 1, escalated: true, escalation: 'window' });
    const premarket = replayActionableBreachChecks({
      line: 10.35,
      marks: [{ at: '2026-10-06T13:05:32.751992Z', price: 10.31 }],
      instrument: 'CODA',
    });
    expect(premarket).toMatchObject({ checks: 0, escalated: false, first_seen_at: null, sentence: null });
  });

  test('the 10/6 NBIS add stays quiet; a line at or under the new cost flags unless it is a scratch', () => {
    expect(addFlagsLineVsCost({
      line: 227.90, blended: 227.6137, isAdd: true, acceptedScratch: false,
    })).toBe(false);
    expect(addFlagsLineVsCost({
      line: 227.6137, blended: 227.6137, isAdd: true, acceptedScratch: false,
    })).toBe(true);
    expect(addFlagsLineVsCost({
      line: 220.80, blended: 227.6137, isAdd: true, acceptedScratch: false,
    })).toBe(true);
    expect(addFlagsLineVsCost({
      line: 220.80, blended: 227.6137, isAdd: true, acceptedScratch: true,
    })).toBe(false);
    expect(addFlagsLineVsCost({
      line: 220.80, blended: 227.6137, isAdd: false, acceptedScratch: false,
    })).toBe(false);
  });

  test('an escalated breach is a sell-now line on the book, and the old counts stay', () => {
    const watchdog = mapLedgerWatchdog({
      summary: [{
        checked_at: '2026-10-08T16:44:06.973851Z',
        invalidation_breaches: 2,
        breaches_actionable: 2,
        breaches_review_at_open: 0,
        breaches_escalated: 2,
        escalated: [
          {
            steward: 'quantanamo', lot_table: 'position_episodes', lot_id: 'nbis',
            instrument: 'NBIS', first_seen_at: '2026-10-08T13:53:02.278126Z',
            breach_age_minutes: 171, escalation: 'next_check',
            sentence: 'NBIS has been under its exit line for 2h 51m — sell now',
          },
        ],
      }],
      breaches: [{
        steward: 'quantanamo', lot_table: 'position_episodes', lot_id: 'nbis', instrument: 'NBIS',
        unit: 'USD', invalidation_price: 227.90, mark: 226.59,
        mark_at: '2026-10-08T16:44:06.973851Z', action_hint: 'exit_full_lot', mark_session: 'rth',
        first_seen_at: '2026-10-08T13:53:02.278126Z', breach_age_minutes: 171,
        check_count: 2, escalated: true, escalation: 'next_check',
        sentence: 'NBIS has been under its exit line for 2h 51m — sell now',
      }],
    });
    expect(watchdogHealthSummary(watchdog)).toMatchObject({
      invalidation_breaches: 2,
      breaches_actionable: 2,
      breaches_escalated: 2,
      escalated: ['NBIS has been under its exit line for 2h 51m — sell now'],
    });
    const nowMs = Date.parse('2026-10-08T16:44:06.973851Z');
    const desk = { watchdog, book: { names: [], observed_at: null }, positions: [], exposures: [], fills: [], intents: [] } as unknown as DeskPayload;
    const books = assembleStewardBooks(desk, nowMs);
    expect(books.sections.find((section) => section.slug === 'quantanamo')?.checks[0]).toEqual({
      id: 'breach-position_episodes-nbis',
      text: 'NBIS has been under its exit line for 2h 51m — sell now',
      tone: 'breach',
    });
    expect(assembleDeskBookHealth(desk, nowMs).alerts[0]?.kind).toBe('invalidation_breach');
  });

  test('the migration is the schema file and replays the 10/8 prints', () => {
    const root = join(import.meta.dir, '../../..');
    const sql = readFileSync(join(root, 'supabase/schemas/67_breach_escalation_line_after_add.sql'), 'utf8');
    expect(readFileSync(join(root, 'supabase/migrations/20261009174645_breach_escalation_line_after_add.sql'), 'utf8')).toBe(sql);
    expect(sql).toContain("interval '15 minutes'");
    expect(sql).toContain('2026-10-08 13:53:02.278126+00');
    expect(sql).toContain('227.72');
    expect(sql).toContain('10.32');
    expect(sql).toContain("has been under its exit line for ");
    expect(sql).toContain('line_at_or_below_cost');
    expect(sql).toContain('accepted_scratch');
    expect(sql).toContain('public.escalated_breaches');
    expect(sql).toContain('public.note_actionable_breaches');
    expect(sql).not.toContain('SECURITY DEFINER');
  });

  test('retired stewards drop out of actionable health counts and keep their keys', () => {
    const watchdog = mapLedgerWatchdog({
      summary: [{
        checked_at: '2026-10-28T17:00:00Z',
        invalidation_breaches: 2,
        breaches_actionable: 2,
        breaches_review_at_open: 0,
        lots_missing_invalidation: 1,
        integrity_issues: 2,
        integrity_errors: 0,
        integrity: { fill_without_position: 1, open_lot_without_thesis: 1 },
        open_lots: 4,
        exposure_over_budget: 1,
        exposure: {
          quantanamo: { unit: 'USD', open_risk: 10, risk_budget: 100, used_share: 0.01, headroom: 90 },
          oddsborne: { unit: 'USD', open_risk: 40, risk_budget: 20, used_share: 2, headroom: -20 },
          bandit: { unit: 'SOL', open_risk: 0, risk_budget: 1, used_share: 0, headroom: 1 },
        },
        learning_gaps: {
          quantanamo: 1,
          oddsborne: 2,
          bandit: 3,
          lots: [
            { steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'pm-1' },
            { steward: 'quantanamo', lot_table: 'position_episodes', lot_id: 'eq-1' },
          ],
        },
        unscoreable_decisions: { quantanamo: 0, oddsborne: 1, bandit: 4 },
        breaches_escalated: 1,
        escalated: [{
          steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'pm-9', instrument: 'NW',
          first_seen_at: '2026-10-28T12:00:00Z', breach_age_minutes: 40, escalation: 'window',
          sentence: 'NW has been under its exit line for 40m — sell now',
        }],
        stale_queued_tests: {
          n: 5,
          quantanamo: 2,
          oddsborne: 3,
          bandit: 0,
          unknown: 0,
          theses: [
            { thesis_id: 'earnings_gap_structure', steward: 'quantanamo', n: 2 },
            { thesis_id: 'sports_devig', steward: 'oddsborne', n: 3 },
          ],
        },
      }],
      breaches: [
        {
          steward: 'quantanamo', lot_table: 'position_episodes', lot_id: 'eq', instrument: 'CIFR',
          unit: 'USD', action_hint: 'exit_full_lot', invalidation_price: 1, mark: 1,
        },
        {
          steward: 'oddsborne', lot_table: 'pm_positions', lot_id: 'pm-9', instrument: 'NW',
          unit: 'USD', action_hint: 'exit_full_lot', invalidation_price: 0.4, mark: 0.2,
        },
      ],
      missing: [{ steward: 'bandit', lot_table: 'meme_positions', lot_id: 'm', instrument: 'YAP', unit: 'SOL' }],
      issues: [
        {
          check_name: 'fill_without_position', severity: 'warn', steward: 'oddsborne',
          ref_table: 'pm_fills', ref_id: 'f', instrument: 'x', detail: 'pm fill has no position_id',
        },
        {
          check_name: 'open_lot_without_thesis', severity: 'warn', steward: 'quantanamo',
          ref_table: 'position_episodes', ref_id: 'eq', instrument: 'CIFR', detail: 'open lot has no thesis_id',
        },
      ],
    });
    const retired = new Set(['oddsborne', 'bandit']);
    const health = watchdogHealthSummary(watchdog, retired);
    expect(health.learning_gaps).toEqual({ quantanamo: 1, oddsborne: 0, bandit: 0 });
    expect(health.unscoreable_decisions).toEqual({ quantanamo: 0, oddsborne: 0, bandit: 0 });
    expect(health.stale_queued_tests).toEqual({
      n: 2,
      quantanamo: 2,
      oddsborne: 0,
      bandit: 0,
      unknown: 0,
      theses: [{ thesis_id: 'earnings_gap_structure', steward: 'quantanamo', n: 2 }],
    });
    expect(health.escalated).toEqual([]);
    expect(health.breaches_escalated).toBe(0);
    expect(health.invalidation_breaches).toBe(1);
    expect(health.breaches_actionable).toBe(1);
    expect(health.lots_missing_invalidation).toBe(0);
    expect(health.integrity_issues).toBe(1);
    expect(health.integrity).toEqual({ open_lot_without_thesis: 1 });
    expect(health.exposure_over_budget).toBe(0);
    expect(watchdog.learning_gaps).toEqual({ quantanamo: 1, oddsborne: 2, bandit: 3 });
    expect(watchdog.unscoreable_decisions.oddsborne).toBe(1);
    expect(watchdog.learning_gap_lots).toHaveLength(2);
    expect(watchdogHealthSummary(watchdog).learning_gaps).toEqual(watchdog.learning_gaps);
  });

  test('a research id sequence behind max(id) is learning health and does not stall the loop', () => {
    const caughtUp = {
      max_id: 229,
      last_value: 229,
      is_called: true,
      lagging: false,
    };
    const behind = {
      max_id: 237,
      last_value: 236,
      is_called: true,
      lagging: true,
    };
    const absent = mapLedgerWatchdog({ summary: [{ learning_stalls: [] }] });
    expect(absent.research_id_sequences).toBeNull();
    expect(researchIdSequenceLine(absent.research_id_sequences)).toBeNull();
    expect(watchdogHealthSummary(absent)).toMatchObject({
      research_id_sequences: null,
      research_id_sequence_line: null,
      learning_loop_stalled: false,
    });
    const lagging = mapLedgerWatchdog({
      summary: [{
        research_id_sequences: {
          research_cycles: behind,
          research_lessons: caughtUp,
        },
      }],
    });
    expect(lagging.research_id_sequences).toEqual({
      research_cycles: behind,
      research_lessons: caughtUp,
    });
    expect(researchIdSequenceLine(lagging.research_id_sequences)).toBe(
      'The research cycle id sequence is behind the newest row.',
    );
    expect(watchdogHealthSummary(lagging)).toMatchObject({
      learning_loop_stalled: false,
      research_id_sequence_line: 'The research cycle id sequence is behind the newest row.',
    });
    const both = mapLedgerWatchdog({
      summary: [{
        research_id_sequences: {
          research_cycles: behind,
          research_lessons: { ...caughtUp, lagging: true, last_value: 200 },
        },
      }],
    });
    expect(researchIdSequenceLine(both.research_id_sequences)).toBe(
      'The research lesson and cycle id sequences are behind the newest rows.',
    );
    expect(mapLedgerWatchdog({
      summary: [{ research_id_sequences: { research_cycles: behind } }],
    }).research_id_sequences).toBeNull();
  });

  test('an incorporated lesson re-taught twice is a rule not taking and does not change ok', () => {
    const summary = 'Sheet build still misses names outside the symbol list.';
    const open = {
      lesson_ids: [197, 223, 226, 241],
      thesis_id: 'earnings_gap_structure',
      summary,
      came_back: 3,
    };
    const chain = {
      ...open,
      violations: 0,
      unclassified: 0,
      rule_costs: 0,
      cost_summaries: [],
      fix_ref: null,
      shipped_at: null,
      status: 'not_taking' as const,
      failed_lesson_id: null,
    };
    const watching = {
      lesson_ids: [197, 223, 226, 241, 245],
      thesis_id: 'earnings_gap_structure',
      summary: 'AAON was again outside the screened universe.',
      came_back: 4,
      violations: 4,
      unclassified: 0,
      rule_costs: 0,
      cost_summaries: [],
      fix_ref: 'PR #204',
      shipped_at: '2026-11-11T18:45:33+00:00',
      status: 'fix_shipped_watching' as const,
      failed_lesson_id: null,
    };
    const failed = {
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
      status: 'fix_failed' as const,
      failed_lesson_id: 204,
    };
    const holding = {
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
      status: 'holding' as const,
      failed_lesson_id: null,
    };
    const refining = {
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
      status: 'refining' as const,
      failed_lesson_id: null,
    };
    const stn = 'Seat pressure cost the in-lane winners again: STN (+14%) and NU (+11.7%) were QD names on sheet 304. The pass was correct under the rules.';
    const acm = 'Seed update: ACM day-0 +11.1% (3.2x), POWL day-0 -0.2%. Both were correctly passed under lesson 194.';
    const costing = {
      lesson_ids: [194, 204, 257, 261, 267],
      thesis_id: 'earnings_gap_structure',
      summary: acm,
      came_back: 4,
      violations: 1,
      unclassified: 0,
      rule_costs: 3,
      cost_summaries: [stn, acm],
      fix_ref: null,
      shipped_at: null,
      status: 'costing' as const,
      failed_lesson_id: null,
    };
    const absent = mapLedgerWatchdog({ summary: [{ learning_stalls: [] }] });
    expect(absent.rules_not_taking).toBeNull();
    expect(absent.lesson_came_back).toBeNull();
    expect(watchdogHealthSummary(absent).rules_not_taking).toEqual([]);
    const mapped = mapLedgerWatchdog({
      summary: [{
        rules_not_taking: [
          open,
          watching,
          failed,
          holding,
          refining,
          costing,
          { lesson_ids: [1], thesis_id: 'x', summary: 'too short', came_back: 0 },
          { ...open, status: 'shipped', lesson_ids: [9, 10, 11] },
          { ...holding, violations: -1, lesson_ids: [7, 8, 9] },
          { ...costing, rule_costs: -1, lesson_ids: [4, 5, 6] },
        ],
        lesson_came_back: [
          { lesson_id: 197, came_back: 3 },
          { lesson_id: '223', came_back: 2 },
          { lesson_id: 226, came_back: 1 },
          { lesson_id: 241, came_back: 0 },
        ],
      }],
    });
    expect(mapped.rules_not_taking).toEqual([chain, watching, failed, holding, refining, costing]);
    expect(mapped.lesson_came_back).toEqual([
      { lesson_id: 197, came_back: 3 },
      { lesson_id: 223, came_back: 2 },
      { lesson_id: 226, came_back: 1 },
    ]);
    expect(cameBackLine(3)).toBe('Came back 3 times.');
    expect(cameBackLine(1)).toBe('Came back 1 time.');
    expect(cameBackLine(0)).toBeNull();
    expect(ruleNotTakingLead('Earnings gap structure', 3)).toBe('Earnings gap structure came back 3 times.');
    expect(ruleNotTakingStatusLine(chain, 'Earnings gap structure'))
      .toBe('Still not taking: Earnings gap structure, taught 3 times, no fix yet.');
    expect(ruleNotTakingStatusLine(watching, 'Earnings gap structure'))
      .toBe('Earnings gap structure fix shipped Nov 11 (PR #204), watching: no repeat since.');
    expect(ruleNotTakingStatusLine(failed, 'Earnings gap structure'))
      .toBe('Earnings gap structure fix shipped Oct 1 (PR #10). Lesson 204 broke the rule after.');
    expect(ruleNotTakingStatusLine(holding, 'Earnings gap structure'))
      .toBe('Earnings gap structure came back 5 times. It broke the rule once, and the later checks say the rule stood.');
    expect(ruleNotTakingStatusLine(refining, 'Earnings gap structure'))
      .toBe('Earnings gap structure came back 2 times. The later lessons narrow the rule.');
    expect(ruleNotTakingStatusLine(costing, 'Earnings gap structure'))
      .toBe('Earnings gap structure came back 4 times. The rule was followed 3 times, and those passes left winners behind.');
    expect(ruleNotTakingStatusLine({ ...costing, rule_costs: 1 }, 'Earnings gap structure'))
      .toBe('Earnings gap structure came back 4 times. The rule was followed once, and those passes left winners behind.');
    expect(ruleNotTakingStatusLine({ ...chain, violations: 1 }, 'Earnings gap structure'))
      .toBe('Still not taking: Earnings gap structure, taught 3 times. The rule was broken once. No fix yet.');
    expect(ruleNotTakingIsAlarm('not_taking')).toBe(true);
    expect(ruleNotTakingIsAlarm('fix_failed')).toBe(true);
    expect(ruleNotTakingIsAlarm('holding')).toBe(false);
    expect(ruleNotTakingIsAlarm('refining')).toBe(false);
    expect(ruleNotTakingIsAlarm('fix_shipped_watching')).toBe(false);
    expect(ruleNotTakingIsAlarm('costing')).toBe(false);
    expect(repeatsNeedVerdictLine(0)).toBeNull();
    expect(repeatsNeedVerdictLine(1)).toBe('1 repeat needs a verdict.');
    expect(repeatsNeedVerdictLine(2)).toBe('2 repeats need a verdict.');
    const withBlank = mapLedgerWatchdog({
      summary: [{
        unclassified_repeats: 2,
        rules_not_taking: [{ ...holding, unclassified: 2, lesson_ids: [156, 233, 275] }],
      }],
    });
    expect(withBlank.unclassified_repeats).toBe(2);
    expect(withBlank.rules_not_taking?.[0]?.unclassified).toBe(2);
    expect(watchdogHealthSummary(withBlank).unclassified_repeats).toBe(2);
    expect(mapLedgerWatchdog({
      summary: [{ rules_not_taking: [{ ...holding, unclassified: -1 }] }],
    }).rules_not_taking).toEqual([]);
    expect(ruleNotTakingStatusLine({ came_back: 4 }, ''))
      .toBe('Still not taking: taught 4 times, no fix yet.');
    const health = watchdogHealthSummary(mapped);
    expect(health.rules_not_taking).toEqual([chain, watching, failed, holding, refining, costing]);
    expect(health.rules_not_taking.filter((row) => ruleNotTakingIsAlarm(row.status)).map((row) => row.status))
      .toEqual(['not_taking', 'fix_failed']);
    const book = assembleDeskBookHealth({
      watchdog: mapped,
      book: { names: [], observed_at: null },
      positions: [],
      exposures: [],
      fills: [],
      intents: [],
    } as unknown as DeskPayload, Date.parse('2026-11-12T18:00:00.000Z'));
    expect(deskHealthSummary(book).integrity_issues).toBe(0);
  });

  test('a missing earnings sheet for the latest entry session is on health and does not change ok', () => {
    const stale = {
      stale: true,
      last_sheet_at: '2026-11-12T13:16:51.902073+00:00',
      sessions_missed: 3,
      latest_entry_session: '2026-11-17',
    };
    const absent = mapLedgerWatchdog({ summary: [{ learning_stalls: [] }] });
    expect(absent.earnings_sheet_stale).toBeNull();
    expect(earningsSheetStaleLine(absent.earnings_sheet_stale)).toBeNull();
    expect(watchdogHealthSummary(absent).earnings_sheet_stale).toBeNull();
    const mapped = mapLedgerWatchdog({ summary: [{ earnings_sheet_stale: stale }] });
    expect(mapped.earnings_sheet_stale).toEqual(stale);
    expect(earningsSheetStaleLine(mapped.earnings_sheet_stale)).toBe(
      'The earnings sheet is stale. Last sheet 12 Nov 2026. 3 sessions missed.',
    );
    expect(watchdogHealthSummary(mapped).earnings_sheet_stale).toEqual(stale);
    expect(earningsSheetStaleLine({ ...stale, stale: false })).toBeNull();
    expect(earningsSheetStaleLine({ ...stale, sessions_missed: 1 })).toBe(
      'The earnings sheet is stale. Last sheet 12 Nov 2026. 1 session missed.',
    );
    expect(earningsSheetStaleLine({
      stale: true,
      last_sheet_at: null,
      sessions_missed: null,
      latest_entry_session: '2026-11-17',
    })).toBe('The earnings sheet has no row for the latest entry session.');
    const health = assembleDeskBookHealth({
      watchdog: mapped,
    } as unknown as DeskPayload, Date.parse('2026-11-17T18:22:00Z'));
    expect(deskHealthSummary(health).integrity_issues).toBe(0);
  });

  test('a buy that reversed a pass with no new fact is a sentence and does not change ok', () => {
    const absent = mapLedgerWatchdog({ summary: [{ learning_stalls: [] }] });
    expect(absent.unnamed_pass_reversals).toBeNull();
    expect(watchdogHealthSummary(absent).unnamed_pass_reversals).toBeNull();
    const row = {
      n: 1,
      lines: ['RBRK was bought Mon 11/30 after a pass on Fri 11/27, and no new fact was named.'],
      rows: [{
        symbol: 'RBRK',
        lot_id: '3315a142-2bc6-4acd-8619-cb1c20bdaaf2',
        prior_decision_id: '178ae978-a4d2-4d75-af6d-47abb2b1dae6',
        passed_on: '2026-11-27',
        bought_on: '2026-11-30',
      }],
    };
    const mapped = mapLedgerWatchdog({ summary: [{ unnamed_pass_reversals: row }] });
    expect(mapped.unnamed_pass_reversals).toEqual(row);
    expect(watchdogHealthSummary(mapped).unnamed_pass_reversals).toEqual(row);
    expect(unnamedPassReversals({
      n: 1,
      lines: ['  ', 4],
      rows: [{ symbol: 'RBRK' }],
    })).toEqual({ n: 1, lines: [], rows: [] });
    expect(unnamedPassReversals({ n: 'nope' })).toBeNull();
    const health = assembleDeskBookHealth({
      watchdog: mapped,
    } as unknown as DeskPayload, Date.parse('2026-12-01T18:00:00Z'));
    expect(deskHealthSummary(health).integrity_issues).toBe(0);

    const schema = readFileSync(join(import.meta.dir, '../../../supabase/schemas/110_unnamed_pass_reversal.sql'), 'utf8');
    const migration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261201183936_unnamed_pass_reversal.sql'), 'utf8');
    expect(migration).toBe(schema);
    expect(schema).toContain('private.nyse_sessions_before');
    expect(schema).toContain("kind := 'earnings_setup'");
    expect(schema).toContain("kind := 'same_day'");
    expect(schema).toContain('private.nyse_sessions_before(v_report_day, 2)');
    expect(schema).toContain('and no new fact was named.');
    expect(schema).toContain('A missed stamp must not stop the buy');
    const trigger = schema.slice(
      schema.indexOf('function private.note_equity_pass_reversal()'),
      schema.indexOf('comment on function private.note_equity_pass_reversal()'),
    );
    expect(trigger).not.toContain('raise exception');
    expect(schema).toContain("v_venue in ('meme', 'equity')");
    expect(schema).toContain('public.steward_name_pass_reversal');
    expect(schema).toContain('revoke all on function public.steward_name_pass_reversal(jsonb) from public, anon, authenticated, oddsborne_worker, bandit_worker');
    expect(schema).toContain('grant execute on function public.steward_name_pass_reversal(jsonb) to quantanamo_worker, service_role');
    expect(schema).toContain('revoke all on function public.unnamed_pass_reversal_watch() from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker');
    expect(schema).toContain('grant execute on function public.unnamed_pass_reversal_watch() to quantanamo_worker, service_role');
    expect(schema).toContain('public.unnamed_pass_reversal_watch() as unnamed_pass_reversals');
    expect(schema).toContain('with (security_invoker = true)');
    const newGrants = [...schema.matchAll(/^grant execute on function (?:private\.(?:nyse_sessions_before|et_day_label|equity_pass_window|latest_equity_pass|equity_pass_reversal_named|note_equity_pass_reversal)|public\.(?:unnamed_pass_reversal_watch|steward_name_pass_reversal))[^;]*;/gm)].map((match) => match[0]);
    expect(newGrants.length).toBeGreaterThan(0);
    for (const grant of newGrants) {
      expect(grant).not.toContain('oddsborne_worker');
      expect(grant).not.toContain('bandit_worker');
      expect(grant).not.toContain('desk_public_reader');
      expect(grant).not.toContain('authenticated');
    }
  });

  test('lessons that came back and were not folded stall the loop and keep the ontology stall', () => {
    const absent = mapLedgerWatchdog({ summary: [{ learning_stalls: [] }] });
    expect(absent.lesson_compounding).toBeNull();
    expect(watchdogHealthSummary(absent)).toMatchObject({
      learning_loop_stalled: false,
      learning_loop_reason: null,
      lesson_compounding: null,
    });

    const quiet = {
      lessons_7d: 4,
      playbook_rules_7d: 1,
      non_rescore_beliefs_7d: 1,
      open_lessons: 2,
      open_lessons_older_than_7d: 0,
      days_since_last_incorporation: 1,
      ready_to_fold: [],
      stalled: false,
      reason: null,
    };
    expect(watchdogHealthSummary(mapLedgerWatchdog({
      summary: [{ lesson_compounding: quiet, learning_stalls: [] }],
    }))).toMatchObject({
      learning_loop_stalled: false,
      learning_loop_reason: null,
      lesson_compounding: quiet,
    });

    const foldedNone = {
      ...quiet,
      lessons_7d: 15,
      playbook_rules_7d: 0,
      non_rescore_beliefs_7d: 0,
      stalled: true,
      reason: '15 lessons this week, none folded into the playbook; 288 came back twice and is still open',
      ready_to_fold: [{
        lesson_id: 288,
        summary: '6/6 streak alone carried no day-0 edge in the AI-drawdown regime (confirms 284/285).',
        created_at: '2026-11-26T00:36:34.411251+00:00',
        open_days: 6,
        confirmations: 2,
        confirmation_ids: [293, 298],
        caveats: [{
          lesson_id: 300,
          role: 'refinement',
          summary: "GTLB miss vs lesson 288's qualifying test. GTLB was the day's best print but its beat margin was not widening.",
        }],
      }],
    };
    const stalled = mapLedgerWatchdog({
      summary: [{ lesson_compounding: foldedNone, learning_stalls: [] }],
    });
    const ready = stalled.lesson_compounding?.ready_to_fold[0];
    expect(ready?.confirmations).toBe(2);
    expect(ready ? readyToFoldLine(ready) : '').toContain('288 came back twice');
    expect(ready ? readyToFoldLine(ready) : '').toContain('Caveat: 300');
    expect(ready ? readyToFoldLine(ready) : '').not.toContain('lineage');
    const health = watchdogHealthSummary(stalled);
    expect(health.learning_loop_stalled).toBe(true);
    expect(health.learning_loop_reason).toBe(foldedNone.reason);
    expect(health.lesson_compounding?.playbook_rules_7d).toBe(0);
    expect(health.learning_stalls).toEqual([]);

    const ontologyStill = watchdogHealthSummary(mapLedgerWatchdog({
      summary: [{
        learning_stalls: ['A test of earnings gap structure has been waiting 12 trading days. Lessons that depend on it still have no verdict.'],
        ontology_freshness: {
          last_first_seen_at: '2026-10-20T00:00:00Z',
          last_seen_at: '2026-11-01T00:00:00Z',
          newest_evidence_at: '2026-11-02T00:00:00Z',
          lag_hours: 1,
          lagging: false,
          created_7d: 0,
          pending: 0,
          starved: true,
          learning_loop: true,
        },
        lesson_compounding: quiet,
      }],
    }));
    expect(ontologyStill.learning_loop_stalled).toBe(true);
    expect(ontologyStill.learning_stalls.length).toBeGreaterThan(0);
    expect(ontologyStill.learning_loop_reason).toBeNull();

    expect(lessonCompounding({ lessons_7d: 1 })).toBeNull();
    expect(lessonCompounding({
      ...quiet,
      ready_to_fold: [{ lesson_id: 12, summary: 'too few', confirmations: 1, caveats: [] }],
    })?.ready_to_fold).toEqual([]);

    const schema = readFileSync(join(import.meta.dir, '../../../supabase/schemas/111_lesson_compounding.sql'), 'utf8');
    const migration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261202190000_lesson_compounding.sql'), 'utf8');
    expect(migration).toBe(schema);
    expect(schema).toContain('research_lesson_repeats');
    expect(schema).toContain("lineage_role = 'confirmation'");
    expect(schema).toContain("lineage_role in ('refinement', 'violation')");
    expect(schema).toContain("coalesce(b.meta->>'kind', '') = 'playbook_rule'");
    expect(schema).toContain("is distinct from 'outcome_rescore'");
    expect(schema).toContain('none folded into the playbook');
    expect(schema).toContain('came back ');
    expect(schema).toContain('and is still open');
    expect(schema).toContain("interval '3 days'");
    expect(schema).toContain("interval '7 days'");
    expect(schema).not.toMatch(/\binsert into\b/i);
    expect(schema).not.toMatch(/\bupdate public\.research_lessons\b/i);
    expect(schema).toContain('revoke all on function public.lesson_compounding() from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker');
    expect(schema).toContain('grant execute on function public.lesson_compounding() to service_role');
    expect(schema).toContain('as lesson_compounding');
    expect(schema).not.toMatch(/grant execute on function public\.lesson_compounding\(\) to [^;]*(oddsborne_worker|bandit_worker)/);

    const aging = {
      ...quiet,
      open_lessons: 46,
      open_lessons_older_than_7d: 25,
      open_lessons_older_than_14d: 18,
      open_lessons_older_than_30d: 6,
      open_lessons_older_than_14d_prior_week: 9,
      oldest_open_lesson: {
        lesson_id: 142,
        summary: 'On 10/20 the guide decided every beat.',
        created_at: '2026-10-20T00:00:00.000Z',
        open_days: 47,
      },
      needs_disposition_n: 14,
      needs_disposition: [{
        lesson_id: 142,
        summary: 'On 10/20 the guide decided every beat. EPS beats with a guide cut went both ways.',
        created_at: '2026-10-20T00:00:00.000Z',
        open_days: 47,
      }],
      stalled: true,
      reason: '18 lessons are still open after two weeks, 6 of them for more than a month, up from 9 a week ago. The oldest is 142, open 47 days',
    };
    const aged = mapLedgerWatchdog({
      summary: [{ lesson_compounding: aging, learning_stalls: [] }],
    });
    expect(aged.lesson_compounding?.open_lessons_older_than_14d).toBe(18);
    expect(aged.lesson_compounding?.open_lessons_older_than_30d).toBe(6);
    expect(aged.lesson_compounding?.oldest_open_lesson?.lesson_id).toBe(142);
    expect(aged.lesson_compounding?.needs_disposition).toHaveLength(1);
    expect(agingLessonsLine(aged.lesson_compounding)).toBe(
      '18 lessons are still open after two weeks, 6 of them for more than a month, up from 9 a week ago. The oldest is 142, open 47 days.',
    );
    const waitingLine = aged.lesson_compounding?.needs_disposition[0]
      ? needsDispositionLine(aged.lesson_compounding.needs_disposition[0])
      : '';
    expect(waitingLine).toContain('142 has been open 47 days and never came back');
    expect(waitingLine).toContain('On 10/20 the guide decided every beat');
    expect(waitingLine).not.toContain('lineage');
    expect(waitingLine).not.toContain('disposition');
    expect(agingLessonsLine(aged.lesson_compounding)).not.toContain('stalled');
    const agedHealth = watchdogHealthSummary(aged);
    expect(agedHealth.learning_loop_stalled).toBe(true);
    expect(agedHealth.learning_loop_reason).toContain('18 lessons are still open after two weeks');
    expect(lessonCompounding(quiet)?.open_lessons_older_than_14d).toBeNull();
    expect(lessonCompounding(quiet)?.needs_disposition).toEqual([]);
    expect(agingLessonsLine(lessonCompounding(quiet))).toBeNull();

    const disposition = readFileSync(join(import.meta.dir, '../../../supabase/schemas/113_lesson_disposition.sql'), 'utf8');
    const dispositionMigration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261207190000_lesson_disposition.sql'), 'utf8');
    expect(dispositionMigration).toBe(disposition);
    expect(disposition).toContain('retired_at is null');
    expect(disposition).toContain("interval '14 days'");
    expect(disposition).toContain("interval '30 days'");
    expect(disposition).toContain("interval '21 days'");
    expect(disposition).toContain('open_lessons_older_than_14d > 10');
    expect(disposition).toContain('lessons are still open after two weeks');
    expect(disposition).toContain('of them for more than a month');
    expect(disposition).toContain('up from ');
    expect(disposition).toContain('a week ago');
    expect(disposition).toContain('The oldest is ');
    expect(disposition).toContain('needs_disposition');
    expect(disposition).toContain("lineage_role = 'confirmation'");
    expect(disposition).toContain('c.n >= 2');
    expect(disposition).toContain("raise exception 'lesson_retired'");
    expect(disposition).toContain('private.retire_research_lesson');
    expect(disposition).toContain('public.retire_research_lesson');
    expect(disposition).toContain('security definer');
    expect(disposition).toContain('security invoker');
    expect(disposition).toContain("set search_path = ''");
    expect(disposition).toContain("'expired_seed'");
    expect(disposition).toContain("'killed_by_test'");
    expect(disposition).toContain("'superseded'");
    expect(disposition).toContain('grant execute on function public.retire_research_lesson(bigint, text, bigint, bigint)');
    expect(disposition).toContain('to quantanamo_worker, service_role');
    expect(disposition).toContain('revoke all on function public.retire_research_lesson(bigint, text, bigint, bigint)');
    expect(disposition).toContain('from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker');
    expect(disposition).not.toMatch(/grant execute on function (?:public|private)\.retire_research_lesson\([\s\S]*?\)\s+to [^;]*(anon|authenticated|oddsborne_worker|bandit_worker|desk_public_reader)/);
    expect(disposition).not.toMatch(/delete from public\.research_lessons/i);
    expect(disposition).toContain('/api/health not-ok');
  });

  test('closed clip feedback is copied onto health and stays absent until the column is there', () => {
    const absent = mapLedgerWatchdog({ summary: [{ open_lots: 1 }] });
    expect(absent.closed_clip_feedback).toBeNull();
    expect(watchdogHealthSummary(absent).closed_clip_feedback).toBeNull();
    const feedback = {
      closed_14d: 8,
      with_lesson: 1,
      with_belief: 1,
      missing_after_1_trading_day: [
        { symbol: 'BURL', closed_at: '2026-12-03T14:36:24.943Z', thesis_id: 'earnings_gap_structure' },
      ],
    };
    const mapped = mapLedgerWatchdog({
      summary: [{ open_lots: 1, closed_clip_feedback: feedback, learning_gaps: { quantanamo: 1, oddsborne: 0, bandit: 0, lots: [] } }],
    });
    expect(mapped.closed_clip_feedback).toEqual(feedback);
    expect(watchdogHealthSummary(mapped).closed_clip_feedback).toEqual(feedback);
    expect(watchdogHealthSummary(mapped).closed_clip_feedback).not.toBe(mapped.closed_clip_feedback);
    expect(mapLedgerWatchdog({ summary: [{ closed_clip_feedback: { closed_14d: 1 } }] }).closed_clip_feedback).toBeNull();
  });

  test('a resolved test with an open lesson is a learning gap after the grace, and absent until the column is there', () => {
    expect(emptyLedgerWatchdog().resolved_test_undisposed).toBeNull();
    expect(mapLedgerWatchdog({ summary: [{ open_lots: 1 }] }).resolved_test_undisposed).toBeNull();
    expect(watchdogHealthSummary(mapLedgerWatchdog({ summary: [{ open_lots: 1 }] })).resolved_test_undisposed).toBeNull();
    const row = {
      n: 12,
      past_grace: 11,
      grace_days: 3,
      gap: true,
      lessons: [{
        lesson_id: 269,
        test_id: 61,
        test_status: 'killed',
        failure_reason: 'sample_too_small: n=1',
        days_since_resolved: 21,
      }, {
        lesson_id: 321,
        test_id: 76,
        test_status: 'killed',
        failure_reason: 'edge_failed',
        days_since_resolved: 2,
      }],
    };
    const mapped = mapLedgerWatchdog({ summary: [{ open_lots: 1, resolved_test_undisposed: row }] });
    expect(mapped.resolved_test_undisposed).toEqual(row);
    expect(mapped.learning_gaps).toEqual({ quantanamo: 0, oddsborne: 0, bandit: 0 });
    const health = watchdogHealthSummary(mapped);
    expect(health.resolved_test_undisposed).toEqual(row);
    expect(health.resolved_test_undisposed).not.toBe(mapped.resolved_test_undisposed);
    expect(health.learning_loop_stalled).toBe(true);
    expect(mapLedgerWatchdog({ summary: [{ resolved_test_undisposed: { n: 1 } }] }).resolved_test_undisposed).toBeNull();

    const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/116_resolved_test_undisposed.sql'), 'utf8');
    const migration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261209193000_resolved_test_undisposed.sql'), 'utf8');
    expect(migration).toBe(sql);
    expect(sql).toContain('wait_kind');
    expect(sql).toContain("'resolved_undisposed'");
    expect(sql).toContain("'kept_seed'");
    expect(sql).toContain('lesson_named_test_id');
    expect(sql).toContain('days_since_resolved >= 3');
    expect(sql).toContain("'killed', 'survived', 'passed', 'retired', 'lookahead_invalid'");
    expect(sql).toContain('private.keep_lesson_as_seed');
    expect(sql).toContain('public.keep_lesson_as_seed');
    expect(sql).toContain('public.resolved_test_undisposed');
    expect(sql).toContain("jsonb_build_object(''resolved_test_undisposed'', g.past_grace)");
    expect(sql).toContain('past the 3 day grace');
    expect(sql).toContain('grant execute on function public.keep_lesson_as_seed(bigint, text, bigint)');
    expect(sql).toContain('to quantanamo_worker, service_role');
    expect(sql).toContain('grant execute on function public.resolved_test_undisposed()');
    expect(sql).toContain('to authenticated, quantanamo_worker, desk_public_reader, service_role');
    expect(sql).toContain('security definer');
    expect(sql).toContain('security invoker');
    expect(sql).toContain("set search_path = ''");
    expect(sql).not.toMatch(/^update public\.research_lessons/im);
    expect(sql).not.toMatch(/delete from public\.research_lessons/i);
    expect(sql).toContain('Does not make /api/health not-ok.');
    expect(sql).toContain('seed_kept_at = null');

    // The view must not refer to its own row type. That made every read run for minutes.
    expect(sql).not.toContain('jsonb_populate_record');
    expect(sql).toContain('offset 0');
    const fix = readFileSync(join(import.meta.dir, '../../../supabase/schemas/117_fix_watchdog_self_reference.sql'), 'utf8');
    const fixMigration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261209203000_fix_watchdog_self_reference.sql'), 'utf8');
    expect(fixMigration).toBe(fix);
    expect(fix).not.toContain('jsonb_populate_record');
    expect(fix).not.toMatch(/drop view/i);
    expect(fix).toContain('create or replace view public.v_ledger_watchdog');
    expect(fix).toContain('public.resolved_test_undisposed()');
    expect(fix).toMatch(/grant select on public\.v_ledger_watchdog\s+to authenticated, quantanamo_worker, desk_public_reader, service_role/);
    expect(fix).toMatch(/grant select on public\.v_ledger_watchdog_base\s+to authenticated, quantanamo_worker, desk_public_reader, service_role/);
    expect(fix).not.toMatch(/oddsborne_worker|bandit_worker/);
  });

  test('zero-delta closes are records, and a survived test with no belief is unbound', () => {
    const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/121_learning_measurement.sql'), 'utf8');
    const migration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261214210000_learning_measurement.sql'), 'utf8');
    expect(migration).toBe(sql);
    expect(sql).toContain('confidence_moves_7d');
    expect(sql).toContain('records_7d');
    expect(sql).toContain('recorded_lessons');
    expect(sql).toContain('kept_seeds');
    expect(sql).toContain('No lesson folded into the playbook in ');
    expect(sql).toContain("b.new_confidence <> b.prior_confidence");
    expect(sql).toContain("coalesce(b.meta->>'kind', '') = 'playbook_rule'");
    expect(sql).toContain('owed_backfill');
    expect(sql).toContain('survived_test_unbound');
    expect(sql).toContain('forward_check');
    expect(sql).toContain('jsonb_populate_record');
    expect(sql).toContain("if def ilike '%jsonb_populate_record%'");
    expect(sql).not.toMatch(/jsonb_populate_record\s*\(/);
    expect(sql).toContain('grant execute on function public.survived_test_unbound()');
    expect(sql).toContain('to authenticated, quantanamo_worker, desk_public_reader, service_role');
    expect(sql).toContain('grant select on table public.survived_test_dispositions');
    expect(sql).toContain('to authenticated, desk_public_reader, quantanamo_worker, service_role');
    expect(sql).toContain('revoke insert, update, delete, truncate on table public.survived_test_dispositions');
    expect(sql).toContain('from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker');
    expect(sql).toContain('grant execute on function public.dispose_survived_test(jsonb)');
    expect(sql).toContain('to quantanamo_worker, service_role');
    expect(sql).toContain('revoke all on function public.dispose_survived_test(jsonb)');
    expect(sql).toContain('from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker');
    expect(sql).not.toMatch(/grant execute on function public\.dispose_survived_test\(jsonb\)\s+to [^;]*(desk_public_reader|anon|authenticated|oddsborne_worker|bandit_worker)/);

    const row = {
      n: 1,
      gap: true,
      tests: [{
        test_id: 82,
        variant_label: 'day0_open_chase_large_surprise_gap_v1',
        lesson_id: 358,
        age_hours: 66,
        age_days: 3,
      }],
    };
    const mapped = mapLedgerWatchdog({ summary: [{ open_lots: 1, survived_test_unbound: row }] });
    expect(mapped.survived_test_unbound).toEqual(row);
    expect(survivedUnboundLine(row.tests[0])).toBe(
      'Test 82, day0_open_chase_large_surprise_gap_v1, lesson 358, 3 days ago',
    );
    const health = watchdogHealthSummary(mapped);
    expect(health.survived_test_unbound).toEqual(row);
    expect(health.learning_loop_stalled).toBe(true);
    expect(health.survived_test_unbound).not.toBe(mapped.survived_test_unbound);

    const quiet = lessonCompounding({
      lessons_7d: 36,
      playbook_rules_7d: 2,
      non_rescore_beliefs_7d: 31,
      confidence_moves_7d: 3,
      records_7d: 28,
      open_lessons: 32,
      recorded_lessons: 17,
      kept_seeds: 7,
      open_lessons_older_than_7d: 20,
      stalled: true,
      reason: 'No lesson folded into the playbook in 5 days while 36 arrived',
      days_since_last_incorporation: 5,
      ready_to_fold: [],
    });
    expect(quiet?.confidence_moves_7d).toBe(3);
    expect(quiet?.records_7d).toBe(28);
    expect(quiet?.open_lessons).toBe(32);
    expect(quiet?.recorded_lessons).toBe(17);
    expect(quiet?.kept_seeds).toBe(7);
    expect(quiet?.reason).toBe('No lesson folded into the playbook in 5 days while 36 arrived');
  });
});
