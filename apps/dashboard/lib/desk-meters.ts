/**
 * Presentation meters for numbers the ledger already has.
 * A missing mark, line, or budget stays missing — never a zero.
 */

export type LineRoomTone = 'room' | 'tight' | 'through' | 'at';

export type LineRoom = {
  /** 0–1 fill of the distance track. */
  room: number;
  label: string;
  tone: LineRoomTone;
};

const TIGHT = 0.03;
/** 20% of room above the line fills the track. Tighter lines read shorter. */
const FULL_AT = 0.2;

/**
 * Distance from a live mark to its invalidation.
 * Null when either price is missing or not a positive finite number.
 */
export function lineRoom(
  mark: number | null | undefined,
  invalidation: number | null | undefined,
): LineRoom | null {
  if (mark == null || invalidation == null) return null;
  if (!(mark > 0) || !(invalidation > 0)) return null;
  if (!Number.isFinite(mark) || !Number.isFinite(invalidation)) return null;
  if (mark < invalidation) {
    const through = (invalidation - mark) / invalidation;
    return {
      room: 1,
      label: `${(through * 100).toFixed(1)}% through the line`,
      tone: 'through',
    };
  }
  if (mark === invalidation) {
    return { room: 0, label: 'at the line', tone: 'at' };
  }
  const fraction = (mark - invalidation) / mark;
  return {
    room: Math.min(1, fraction / FULL_AT),
    label: `${(fraction * 100).toFixed(1)}% above the line`,
    tone: fraction < TIGHT ? 'tight' : 'room',
  };
}

/**
 * How full the risk budget is, capped at 1.
 * Null when the budget is missing or not a positive number.
 */
export function budgetFill(openRisk: number | null | undefined, budget: number | null | undefined): number | null {
  if (openRisk == null || budget == null) return null;
  if (!(budget > 0) || !Number.isFinite(openRisk) || !Number.isFinite(budget)) return null;
  if (openRisk < 0) return null;
  return Math.min(1, openRisk / budget);
}
