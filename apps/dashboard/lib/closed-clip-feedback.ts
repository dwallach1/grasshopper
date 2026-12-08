/**
 * Closed equity clip feedback. A lesson or a belief counts only when it
 * names the episode id. A symbol in the summary does not. A recorded
 * no-lesson disposition is quiet: no chip.
 */
import type { JsonObjectRow } from './ledger-map';

export const CLIP_NEEDS_LESSON = 'needs lesson';

export type ClosedClipDisposition = {
  episode_id: string;
  reason: string;
  lesson_id: number | null;
};

type ChipLesson = { id: number; episode_id?: string | null };
type ChipBelief = {
  kind?: string | null;
  lot_id?: string | null;
  lot_table?: string | null;
  episode_id?: string | null;
};

function beliefNamesEpisode(row: ChipBelief, episodeId: string): boolean {
  if ((row.kind ?? '').trim().toLowerCase() === 'outcome_rescore') return false;
  if (row.episode_id && row.episode_id === episodeId) return true;
  return row.lot_table === 'position_episodes' && row.lot_id === episodeId;
}

/**
 * `lesson #N`, `belief`, or `needs lesson`. Null when a steward already
 * recorded that this clip has no lesson.
 */
export function closedClipChipLabel(input: {
  episodeId: string;
  lessons: readonly ChipLesson[];
  beliefs: readonly ChipBelief[];
  disposed?: boolean;
}): string | null {
  if (input.disposed) return null;
  const episodeId = input.episodeId.trim();
  if (!episodeId) return null;
  const lessonIds = input.lessons
    .filter((row) => row.episode_id === episodeId && Number.isFinite(row.id) && row.id > 0)
    .map((row) => row.id);
  if (lessonIds.length) return `lesson #${Math.max(...lessonIds)}`;
  if (input.beliefs.some((row) => beliefNamesEpisode(row, episodeId))) return 'belief';
  return CLIP_NEEDS_LESSON;
}

export function mapClipDispositions(rows: readonly JsonObjectRow[]): ClosedClipDisposition[] {
  const out: ClosedClipDisposition[] = [];
  for (const row of rows) {
    const episodeId = typeof row.episode_id === 'string' ? row.episode_id.trim() : '';
    const reason = typeof row.reason === 'string' ? row.reason.trim() : '';
    if (!episodeId || !reason) continue;
    const rawLesson = row.lesson_id;
    const lessonId = rawLesson === null || rawLesson === undefined || rawLesson === ''
      ? null
      : Number(rawLesson);
    out.push({
      episode_id: episodeId,
      reason,
      lesson_id: lessonId !== null && Number.isFinite(lessonId) && lessonId > 0 ? lessonId : null,
    });
  }
  return out;
}
