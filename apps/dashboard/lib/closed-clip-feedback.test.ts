import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { closedClipChipLabel, CLIP_NEEDS_LESSON, mapClipDispositions } from './closed-clip-feedback';

const BURL = 'f7715396-6077-4cac-a33d-37030c0863a2';
const OLLI = '7afdd154-0d40-48b9-a36c-49c311bc12f9';

describe('closed clip chip', () => {
  test('names the lesson, the belief, or that a lesson is still needed', () => {
    expect(closedClipChipLabel({
      episodeId: BURL,
      lessons: [{ id: 41, episode_id: OLLI }, { id: 42, episode_id: BURL }, { id: 40, episode_id: BURL }],
      beliefs: [],
    })).toBe('lesson #42');
    expect(closedClipChipLabel({
      episodeId: OLLI,
      lessons: [{ id: 42, episode_id: BURL }],
      beliefs: [{ kind: 'trade_close_lesson', lot_table: 'position_episodes', lot_id: OLLI }],
    })).toBe('belief');
    expect(closedClipChipLabel({
      episodeId: OLLI,
      lessons: [{ id: 9, episode_id: null }],
      beliefs: [{ kind: 'trade_close_lesson', lot_id: OLLI, rationale: 'OLLI' } as never],
    })).toBe(CLIP_NEEDS_LESSON);
    expect(closedClipChipLabel({
      episodeId: OLLI,
      lessons: [],
      beliefs: [{ kind: 'outcome_rescore', episode_id: OLLI }],
    })).toBe(CLIP_NEEDS_LESSON);
    expect(closedClipChipLabel({
      episodeId: BURL,
      lessons: [],
      beliefs: [],
      disposed: true,
    })).toBeNull();
  });

  test('a disposition row keeps the episode id and drops a blank reason', () => {
    expect(mapClipDispositions([
      { episode_id: BURL, reason: 'no_new_fact', lesson_id: null },
      { episode_id: OLLI, reason: '  ', lesson_id: 4 },
      { episode_id: '  ', reason: 'scratch', lesson_id: null },
    ])).toEqual([{ episode_id: BURL, reason: 'no_new_fact', lesson_id: null }]);
  });
});

describe('closed clip feedback sql', () => {
  const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/115_closed_clip_feedback.sql'), 'utf8');
  const migration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261208193000_closed_clip_feedback.sql'), 'utf8');

  test('the migration matches the schema and links clips by episode id', () => {
    expect(migration).toBe(sql);
    expect(sql).toContain('add column if not exists episode_id uuid');
    expect(sql).toContain('private.belief_episode_id');
    expect(sql).toContain("coalesce(p_meta->>'lot_table', '') = 'position_episodes'");
    expect(sql).toContain('having count(distinct b.episode_id) = 1');
    expect(sql).toContain('public.record_clip_no_lesson');
    expect(sql).toContain("v_reason not in ('no_new_fact', 'scratch', 'already_covered')");
    expect(sql).toContain('grant execute on function public.record_clip_no_lesson(uuid, text, bigint)');
    expect(sql).toContain('to quantanamo_worker, service_role;');
    expect(sql).toContain('revoke all on function public.record_clip_no_lesson(uuid, text, bigint)');
    expect(sql).toContain('from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker');
    expect(sql).toContain('public.equity_feedback_due_at');
    expect(sql).toContain('d is distinct from v_same');
    expect(sql).toContain('as closed_clip_feedback');
    expect(sql).toContain('chain_lesson.summary');
    expect(sql).toContain('not c.has_lesson');
    expect(sql).toContain('not c.has_belief');
    expect(sql).toContain('not c.disposed');
    expect(sql).not.toContain('lesson_mentions_symbol');
    expect(sql).not.toContain('average_cost');
    expect(sql).not.toContain('steward_close_lesson');
    expect(sql).not.toMatch(/update\s+public\.desk_rules/i);
    expect(sql).not.toMatch(/insert\s+into\s+public\.belief_updates/i);
  });
});
