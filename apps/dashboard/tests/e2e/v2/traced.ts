/**
 * Mirror of the WATERLINE shared contract.
 * TODO(WS3): replace with `lib/desk-v2/types.ts` (`Traced<T>`, `HomeModel`,
 * `WaterlineInput`) when that file lands. Field names match UX_BIBLE_V2 §14.
 */

export type Traced<T> = {
  value: T | null;
  source: string;
  row_id: string | null;
  observed_at: string | null;
  missing_reason: string | null;
};

export type RatchetStage = 'none' | 'at_cost' | 'trail' | 'half_sold';

export type TipTemp = 'lumen' | 'neutral' | 'ember' | 'breath' | 'signal' | 'missing';

export function traced<T>(
  value: T | null,
  source: string,
  rowId: string | null,
  observedAt: string | null,
  missingReason: string | null,
): Traced<T> {
  return {
    value,
    source,
    row_id: rowId,
    observed_at: observedAt,
    missing_reason: missingReason,
  };
}

/** Map a stored stage word. Unknown words stay missing rather than becoming `none`. */
export function readStage(raw: string | null): RatchetStage | null {
  if (raw === 'none') return 'none';
  if (raw === 'cost' || raw === 'at_cost') return 'at_cost';
  if (raw === 'trail') return 'trail';
  if (raw === 'half_sold') return 'half_sold';
  return null;
}

/** Tip temperature from distance in percent points. Null distance is missing, not zero. */
export function tipTemp(distancePct: number | null): TipTemp {
  if (distancePct === null) return 'missing';
  if (distancePct < 0) return 'signal';
  if (distancePct < 1) return 'breath';
  if (distancePct < 2) return 'ember';
  if (distancePct < 5) return 'neutral';
  return 'lumen';
}
