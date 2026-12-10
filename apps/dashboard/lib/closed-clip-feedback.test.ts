import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  CLIP_LESSON_OWED,
  closedClipChipLabel,
  clipNoteFollowsChip,
  listClosedClipFeedback,
  mapClipDispositions,
} from './closed-clip-feedback';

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
    })).toBe(CLIP_LESSON_OWED);
    expect(closedClipChipLabel({
      episodeId: OLLI,
      lessons: [],
      beliefs: [{ kind: 'outcome_rescore', episode_id: OLLI }],
    })).toBe(CLIP_LESSON_OWED);
    expect(closedClipChipLabel({
      episodeId: BURL,
      lessons: [],
      beliefs: [],
      disposed: true,
    })).toBeNull();
    expect(closedClipChipLabel({
      episodeId: OLLI,
      lessons: [],
      beliefs: [],
      disposition: { reason: 'already_covered', lesson_id: 17 },
    })).toBe('covered by #17');
    expect(closedClipChipLabel({
      episodeId: BURL,
      lessons: [{ id: 42, episode_id: BURL }],
      beliefs: [],
      disposition: { reason: 'already_covered', lesson_id: 17 },
    })).toBe('lesson #42');
    expect(closedClipChipLabel({
      episodeId: OLLI,
      lessons: [],
      beliefs: [],
      disposition: { reason: 'scratch', lesson_id: null },
    })).toBeNull();
    expect(clipNoteFollowsChip('lesson owed')).toBe(false);
    expect(clipNoteFollowsChip('covered by #17')).toBe(false);
    expect(clipNoteFollowsChip('lesson #42')).toBe(true);
    expect(clipNoteFollowsChip(null)).toBe(true);
  });

  test('the bundle list is one chip per closed equity lot', () => {
    expect(listClosedClipFeedback({
      positions: [
        { id: OLLI, symbol: 'OLLI', status: 'closed' },
        { id: BURL, symbol: 'BURL', status: 'open' },
      ],
      lessons: [],
      beliefs: [],
      clip_dispositions: [],
    })).toEqual([{ episode_id: OLLI, symbol: 'OLLI', chip: CLIP_LESSON_OWED }]);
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

describe('steward dispose closed clip sql', () => {
  const sql = readFileSync(join(import.meta.dir, '../../../supabase/schemas/118_steward_dispose_closed_clip.sql'), 'utf8');
  const migration = readFileSync(join(import.meta.dir, '../../../supabase/migrations/20261210183000_steward_dispose_closed_clip.sql'), 'utf8');

  test('the migration matches the schema and keeps the desk reader read-only', () => {
    expect(migration).toBe(sql);
    expect(sql).toContain('public.steward_dispose_closed_clip');
    expect(sql).toContain("v_reason not in ('already_covered', 'no_new_information', 'scratch')");
    expect(sql).toContain('already_covered requires lesson_id');
    expect(sql).toContain('no_new_information requires a short note');
    expect(sql).toContain('private.owed_closed_clip_feedback');
    expect(sql).toContain('not c.has_lesson');
    expect(sql).toContain('not c.has_belief');
    expect(sql).toContain('not c.disposed');
    expect(sql).toContain("'owed_feedback', v_owed");
    expect(sql).toContain("'owed_feedback', private.owed_closed_clip_feedback()");
    expect(sql).toContain('grant execute on function public.steward_dispose_closed_clip(jsonb)');
    expect(sql).toContain('to quantanamo_worker, service_role;');
    expect(sql).toContain('from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker');
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)\s+on\s+(table\s+)?public\.closed_clip_dispositions\s+to\s+desk_public_reader/i);
    expect(sql).not.toMatch(/insert\s+into\s+public\.research_lessons/i);
    expect(sql).not.toMatch(/insert\s+into\s+public\.belief_updates/i);
    expect(sql).not.toContain('7afdd154-0d40-48b9-a36c-49c311bc12f9');
    expect(sql).not.toContain('6d6039ad-36f8-4d07-9199-35619b60ccd3');
  });
});
