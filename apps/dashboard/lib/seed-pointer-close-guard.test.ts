import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';

const schema = join(import.meta.dir, '../../../supabase/schemas/120_seed_pointer_backfill_and_close_guard.sql');
const migration = join(import.meta.dir, '../../../supabase/migrations/20261214170000_seed_pointer_backfill_and_close_guard.sql');

const LINKED = [
  ['2fe83bb4-8d1e-4abf-97ed-46c9980205e9', '349'],
  ['634dbdcc-bff4-43d0-b901-714120419d30', '344'],
  ['7fcf2678-1263-4662-956e-a049c1ba2102', '356'],
  ['62612763-aba4-4727-8be3-5743fe4663e5', '343'],
  ['5363bc39-eaff-44ee-91cf-fdb22cabd7ac', '357'],
  ['0cc6aa1c-f43a-4e51-b4ff-9dfdeca390fc', '347'],
  ['4c75d543-4e0a-4b1f-a97c-2ea4aed75d36', '353'],
  ['e0690d6f-7bff-4e19-a4ba-4cfb63a4b1b1', '354'],
  ['fe55d31c-f595-4602-9ae8-c38129105bc5', '348'],
  ['0790f0e2-0c3d-4a76-9b6b-d7486dcab095', '355'],
] as const;

const BURL_BELIEF = '08e6f6a1-0439-407f-b85a-7f805feebab8';

describe('seed pointer backfill and close guard', () => {
  const sql = readFileSync(schema, 'utf8');

  test('the migration matches the schema', () => {
    expect(readFileSync(migration, 'utf8')).toBe(sql);
  });

  test('a null seed pointer can be filled, and an existing pointer stays already_kept', () => {
    const fn = sql.slice(
      sql.indexOf('create or replace function private.keep_lesson_as_seed'),
      sql.indexOf('comment on function private.keep_lesson_as_seed'),
    );
    const replay = fn.indexOf('v_replayed := true');
    const backfill = fn.indexOf('v_pointer_backfilled := true');
    const kept = fn.lastIndexOf("raise exception 'already_kept'");
    expect(replay).toBeGreaterThan(0);
    expect(backfill).toBeGreaterThan(replay);
    expect(kept).toBeGreaterThan(backfill);
    expect(fn).toContain('v_lesson.seed_requeue_test_id is null');
    expect(fn).toContain('v_lesson.seed_requeue_queue_id is null');
    expect(fn).toContain('v_requeue_test is not null or v_requeue_queue is not null');
    expect(fn).toContain("'pointer_backfilled', v_pointer_backfilled");
    expect(fn).toContain("v_status not in ('queued', 'running')");
    expect(fn).toContain("v_status not in ('open', 'queued', 'claimed', 'pending')");
    expect(fn).toContain("v_target not in ('strategy_test', 'research_queue')");
    const backfillBody = fn.slice(fn.indexOf('elsif v_lesson.seed_requeue_test_id is null'), fn.indexOf('else\n      raise exception \'already_kept\''));
    expect(backfillBody).toContain('seed_requeue_test_id = v_requeue_test');
    expect(backfillBody).toContain('seed_requeue_queue_id = v_requeue_queue');
    expect(backfillBody).not.toContain('seed_reason = v_reason');
    expect(backfillBody).not.toContain('seed_kept_at =');
  });

  test('keep_lesson_as_seed grants stay on quantanamo_worker and service_role', () => {
    const grants = [...sql.matchAll(/^grant execute on function (?:public|private)\.keep_lesson_as_seed\(bigint, text, bigint, text\)\s+to ([^;]+);/gm)];
    expect(grants).toHaveLength(2);
    for (const grant of grants) {
      expect(grant[1]).toBe('quantanamo_worker, service_role');
    }
    expect(sql).toContain('revoke all on function private.keep_lesson_as_seed(bigint, text, bigint, text)');
    expect(sql).toContain('revoke all on function public.keep_lesson_as_seed(bigint, text, bigint, text)');
    expect(sql).toContain('from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;');
    const executeGrants = [...sql.matchAll(/^grant execute on function [^;]+;/gm)].map((match) => match[0]);
    for (const grant of executeGrants) {
      if (grant.includes('keep_lesson_as_seed')) {
        expect(grant).not.toContain('oddsborne_worker');
        expect(grant).not.toContain('bandit_worker');
        expect(grant).not.toContain('desk_public_reader');
        expect(grant).not.toContain('anon');
      }
    }
  });

  test('a lesson summary writes a new lesson, and the match runs only when that summary is absent', () => {
    const fn = sql.slice(
      sql.indexOf('create or replace function public.steward_close_lesson'),
      sql.indexOf('comment on function public.steward_close_lesson'),
    );
    const named = fn.indexOf("if nullif(p->>'research_lesson_id', '') is not null then");
    const summary = fn.indexOf('elsif v_lesson_summary is not null then');
    const summaryGuard = fn.indexOf("raise exception 'refusal:input: lesson_summary, lesson_type, and cycle_id are required'");
    const match = fn.indexOf("elsif v_kind = 'trade_close_lesson' then\n    v_lesson := private.match_trade_close_lesson(v_thesis, now(), v_symbol, null);");
    const noLesson = fn.indexOf('if v_lesson is null and v_lesson_summary is null then');
    const noLessonGuard = fn.indexOf("raise exception 'refusal:input: lesson_summary, lesson_type, and cycle_id are required'", noLesson);
    const dry = fn.indexOf('if v_dry then');
    const belief = fn.indexOf('insert into public.belief_updates');
    const lesson = fn.indexOf('if v_lesson_summary is not null then\n    insert into public.research_lessons');
    expect(named).toBeGreaterThan(0);
    expect(summary).toBeGreaterThan(named);
    expect(summaryGuard).toBeGreaterThan(summary);
    expect(summaryGuard).toBeLessThan(match);
    const summaryBlock = fn.slice(summary, match);
    expect(summaryBlock).toContain('v_lesson_type is null');
    expect(summaryBlock).toContain("coalesce(p->>'cycle_id', '') !~ '^[0-9]+$'");
    expect(match).toBeGreaterThan(summary);
    expect(noLesson).toBeGreaterThan(match);
    expect(noLessonGuard).toBeGreaterThan(noLesson);
    expect(dry).toBeGreaterThan(noLessonGuard);
    expect(belief).toBeGreaterThan(noLessonGuard);
    expect(lesson).toBeGreaterThan(noLessonGuard);
    const noLessonBlock = fn.slice(noLesson, noLessonGuard);
    expect(noLessonBlock).toContain('v_lesson is null and v_lesson_summary is null');
    expect(noLessonBlock).not.toContain('v_lesson_type is null');
    expect(fn).toContain("when v_lesson_summary is not null then 'belief_updates,research_lessons'");
    expect(sql).toContain('revoke all on function public.steward_close_lesson(jsonb) from public, anon, authenticated;');
    expect(sql).toContain('grant execute on function public.steward_close_lesson(jsonb) to quantanamo_worker, oddsborne_worker, bandit_worker, service_role;');
  });

  test('the orphan link is an idempotent update and leaves BURL unmatched', () => {
    expect(sql).toContain('having count(*) = 1');
    expect(sql).toContain("nullif(b.meta->>'research_lesson_id', '') is null");
    expect(sql).toContain('l.id between 343 and 357');
    expect(sql).toContain("pe.symbol = b.meta->>'symbol'");
    expect(sql).toContain("b.meta->>'lot_id' = b.episode_id::text");
    expect(sql).toContain('belief_updates_trade_close_lesson_idx');
    expect(sql).toContain("taken.meta->>'research_lesson_id' = l.id::text");
    expect(sql).not.toMatch(/\bdelete\s+from\s+public\.(belief_updates|research_lessons)\b/i);
    expect(sql).not.toContain('jsonb_populate_record');
    expect(sql).not.toMatch(/\bdrop\s+view\b/i);
    const update = sql.slice(sql.indexOf('with candidates as ('));
    for (const [belief, lesson] of LINKED) {
      expect(update).toContain(`'${belief}'`);
      expect(sql).toContain(`${belief}`);
      expect(sql).toContain(`-> ${lesson} already on `);
    }
    expect(update).not.toContain(BURL_BELIEF);
    expect(sql).toContain(`Left unmatched, no lesson in 343-357: ${BURL_BELIEF} BURL`);
    const grants = [...sql.matchAll(/^grant\b[^;]*;/gim)].map((match) => match[0]);
    expect(grants).toHaveLength(3);
    for (const grant of grants) {
      expect(grant).not.toMatch(/\bto\s+[^;]*\bdesk_public_reader\b/i);
      expect(grant).not.toMatch(/\bto\s+anon\b/i);
      expect(grant).not.toMatch(/\bto\s+public\b/i);
    }
  });
});
