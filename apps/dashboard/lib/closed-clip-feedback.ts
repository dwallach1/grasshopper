/**
 * Closed equity clip feedback. A lesson or a belief counts only when it
 * names the episode id. A symbol in the summary does not. already_covered
 * names the lesson that covers the clip. scratch and no_new_fact stay quiet.
 */
import { CLOSED_POSITION } from './book-holdings';
import type { JsonObjectRow } from './ledger-map';

export const CLIP_LESSON_OWED = 'lesson owed';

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
 * `lesson #N`, `covered by #N`, `belief`, or `lesson owed`.
 * Null when a scratch or no_new_fact disposition is already stored,
 * or when `disposed` is set without a covering lesson.
 * A lesson bound to the episode wins over a disposition.
 */
export function closedClipChipLabel(input: {
  episodeId: string;
  lessons: readonly ChipLesson[];
  beliefs: readonly ChipBelief[];
  disposed?: boolean;
  disposition?: { reason: string; lesson_id: number | null } | null;
}): string | null {
  const episodeId = input.episodeId.trim();
  if (!episodeId) return null;
  const lessonIds = input.lessons
    .filter((row) => row.episode_id === episodeId && Number.isFinite(row.id) && row.id > 0)
    .map((row) => row.id);
  if (lessonIds.length) return `lesson #${Math.max(...lessonIds)}`;
  const reason = (input.disposition?.reason ?? '').trim().toLowerCase();
  const coverId = input.disposition?.lesson_id;
  if (reason === 'already_covered' && coverId !== null && coverId !== undefined && Number.isFinite(coverId) && coverId > 0) {
    return `covered by #${coverId}`;
  }
  if (input.disposed || input.disposition) return null;
  if (input.beliefs.some((row) => beliefNamesEpisode(row, episodeId))) return 'belief';
  return CLIP_LESSON_OWED;
}

/** The close note is the bound lesson or belief. An owed or covered chip does not borrow another lesson's words. */
export function clipNoteFollowsChip(chip: string | null | undefined): boolean {
  if (chip === CLIP_LESSON_OWED) return false;
  if (chip?.startsWith('covered by #')) return false;
  return true;
}

export type ClosedClipFeedbackRow = {
  episode_id: string;
  symbol: string;
  chip: string | null;
};

/** One chip per closed equity lot already on the desk bundle. Does not invent a price. */
export function listClosedClipFeedback(desk: {
  positions?: readonly { id: string; symbol: string; status: string }[];
  lessons?: readonly ChipLesson[];
  beliefs?: readonly ChipBelief[];
  clip_dispositions?: readonly ClosedClipDisposition[];
}): ClosedClipFeedbackRow[] {
  const out: ClosedClipFeedbackRow[] = [];
  for (const row of desk.positions ?? []) {
    if (!CLOSED_POSITION.has(row.status.trim().toLowerCase())) continue;
    const symbol = row.symbol.trim();
    const episodeId = row.id.trim();
    if (!symbol || !episodeId) continue;
    const disposition = (desk.clip_dispositions ?? []).find((item) => item.episode_id === episodeId) ?? null;
    out.push({
      episode_id: episodeId,
      symbol,
      chip: closedClipChipLabel({
        episodeId,
        lessons: desk.lessons ?? [],
        beliefs: desk.beliefs ?? [],
        disposed: Boolean(disposition),
        disposition,
      }),
    });
  }
  return out;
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
