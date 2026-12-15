import type { Traced } from './types';

export function traced<T>(
  value: T,
  source: string,
  rowId: string | null,
  field: string,
  observedAt: string | null,
  writer: string | null,
): Traced<T> {
  return {
    value,
    source,
    row_id: rowId,
    field,
    observed_at: observedAt,
    writer,
    missing_reason: null,
  };
}

export function missing<T>(source: string | null, field: string | null, reason: string): Traced<T> {
  return {
    value: null,
    source,
    row_id: null,
    field,
    observed_at: null,
    writer: null,
    missing_reason: reason,
  };
}
