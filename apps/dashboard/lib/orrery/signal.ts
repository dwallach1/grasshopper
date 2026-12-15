/**
 * A stored reading, or an explicit gap.
 * Missing stays missing. Callers render that gap as NO SIGNAL.
 */

export type Signal<T> = {
  readonly state: 'stored' | 'missing';
  readonly value: T | null;
  readonly source: string | null;
  readonly observedAt: string | null;
};

export function storedSignal<T>(value: T, source: string, observedAt: string | null): Signal<T> {
  return { state: 'stored', value, source, observedAt };
}

export function missingSignal<T>(source: string | null): Signal<T> {
  return { state: 'missing', value: null, source, observedAt: null };
}

/** A finite number is stored. Null, NaN, and infinity are missing. */
export function numberSignal(
  value: number | null,
  source: string,
  observedAt: string | null,
): Signal<number> {
  if (value === null || !Number.isFinite(value)) return missingSignal(source);
  return storedSignal(value, source, observedAt);
}
