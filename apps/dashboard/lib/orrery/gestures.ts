/** Pointer readings for the ladder. The scene applies these; the math stays here. */

export const DOUBLE_TAP_MS = 280;
export const SWIPE_DOWN_PX = 56;
export const COMPARE_SWIPE_PX = 48;
export const TAP_SLOP_PX = 12;

export type GestureReading =
  | { readonly kind: 'orbit'; readonly dx: number; readonly dy: number }
  | { readonly kind: 'pinch'; readonly scale: number }
  | { readonly kind: 'home' }
  | { readonly kind: 'back' }
  | { readonly kind: 'compare' }
  | { readonly kind: 'none' };

export function pinchScale(startSpan: number, span: number): number | null {
  if (!(startSpan > 0) || !(span > 0)) return null;
  if (!Number.isFinite(startSpan) || !Number.isFinite(span)) return null;
  return span / startSpan;
}

export function isDoubleTap(elapsedMs: number, movementPx: number): boolean {
  return elapsedMs >= 0 && elapsedMs <= DOUBLE_TAP_MS && movementPx <= TAP_SLOP_PX;
}

/**
 * One finger drags the orbit. A downward flick steps back out of a lot.
 * Two fingers pinch. A sideways two-finger flick opens the three-up compare.
 */
export function readGesture(
  pointers: number,
  dx: number,
  dy: number,
  span: number,
  startSpan: number,
): GestureReading {
  if (pointers >= 2) {
    const scale = pinchScale(startSpan, span);
    if (scale !== null && Math.abs(scale - 1) >= 0.02) return { kind: 'pinch', scale };
    if (Math.abs(dx) >= COMPARE_SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.4) return { kind: 'compare' };
    return { kind: 'none' };
  }
  if (dy >= SWIPE_DOWN_PX && dy > Math.abs(dx) * 1.3) return { kind: 'back' };
  if (Math.abs(dx) > 0 || Math.abs(dy) > 0) return { kind: 'orbit', dx, dy };
  return { kind: 'none' };
}
