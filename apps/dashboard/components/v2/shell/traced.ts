/**
 * Local mirror of the WS3 contract (lib/desk-v2/types.ts), which is not on
 * this branch. TODO(WS3): import Traced from lib/desk-v2/types.ts and delete
 * this file once that module exists.
 */

export type Traced<T> = {
  value: T | null;
  source: string;
  rowId: string | null;
  observedAt: string | null;
  missingReason: string | null;
};

export function traced<T>(value: T, source: string, rowId: string, observedAt: string): Traced<T> {
  return { value, source, rowId, observedAt, missingReason: null };
}

export function missingTrace<T>(source: string, reason: string): Traced<T> {
  return { value: null, source, rowId: null, observedAt: null, missingReason: reason };
}
