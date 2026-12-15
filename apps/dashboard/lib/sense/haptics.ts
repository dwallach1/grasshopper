/**
 * Haptic plans.
 * iOS has no navigator.vibrate. Since iOS 26.5 a switch ticks the Taptic Engine
 * only on a direct tap, so scripted events (scrub detents, a lock-on that was
 * not that tap) fall back to the lock-on blip. This module never calls click().
 */

export type HapticCue = 'tap' | 'lock-on' | 'near-line' | 'scrub-detent' | 'breach';
export type HapticPlatform = 'ios' | 'android' | 'other';
export type HapticSound = 'none' | 'tick' | 'double-tick' | 'breach';

export type HapticPlan = {
  vibrateMs: readonly number[];
  sound: HapticSound;
};

/** Android tap and lock-on. */
export const TAP_MS = 10;
/** Android scrub detent. */
export const SCRUB_MS = 8;
/** Android near-line: tick, gap, tick. The gap is the 80 ms from the palette. */
export const NEAR_LINE_PATTERN: readonly number[] = [TAP_MS, 80, TAP_MS];
/**
 * In-page Android breach buzz. The palette calls it long and gives no millisecond
 * value; the push itself vibrates through the system notification, not this pulse.
 * 400 ms is the page pulse: long beside the 8–10 ms ticks, short of a notification.
 */
export const BREACH_BUZZ_MS = 400;

export function hapticPlatform(userAgent: string, maxTouchPoints: number): HapticPlatform {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  if (userAgent.includes('Macintosh') && maxTouchPoints > 1) return 'ios';
  if (userAgent.includes('Android')) return 'android';
  return 'other';
}

export function planHaptic(cue: HapticCue, platform: HapticPlatform, directTap: boolean): HapticPlan {
  if (platform === 'android') {
    if (cue === 'scrub-detent') return { vibrateMs: [SCRUB_MS], sound: 'none' };
    if (cue === 'near-line') return { vibrateMs: NEAR_LINE_PATTERN, sound: 'none' };
    if (cue === 'breach') return { vibrateMs: [BREACH_BUZZ_MS], sound: 'breach' };
    return { vibrateMs: [TAP_MS], sound: 'none' };
  }
  if (platform === 'ios') {
    if (cue === 'scrub-detent') return { vibrateMs: [], sound: 'tick' };
    if (cue === 'near-line') return { vibrateMs: [], sound: 'double-tick' };
    if (cue === 'breach') return { vibrateMs: [], sound: 'breach' };
    if (directTap) return { vibrateMs: [], sound: 'none' };
    return { vibrateMs: [], sound: 'tick' };
  }
  if (cue === 'near-line') return { vibrateMs: [], sound: 'double-tick' };
  if (cue === 'breach') return { vibrateMs: [], sound: 'breach' };
  return { vibrateMs: [], sound: 'tick' };
}

export function directTapPlan(cue: HapticCue, platform: HapticPlatform): HapticPlan {
  return planHaptic(cue, platform, true);
}

export function scriptedPlan(cue: HapticCue, platform: HapticPlatform): HapticPlan {
  return planHaptic(cue, platform, false);
}

/** Attributes for a control whose own tap ticks the Taptic Engine. Do not call click() on it. */
export function armIosHapticSwitch(input: HTMLInputElement | null): void {
  if (!input) return;
  input.type = 'checkbox';
  input.setAttribute('switch', '');
}
