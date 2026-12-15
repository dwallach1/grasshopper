/**
 * iOS treats Web Audio as ambient unless the page sets a playback session,
 * and the silent switch mutes ambient audio. Playback is set only after the
 * operator opts in, and only from the gesture that unlocks the context.
 */

export type SessionKind = 'playback' | 'ambient';

export function sessionForSound(sound: boolean): SessionKind {
  return sound ? 'playback' : 'ambient';
}

type AudioSession = { type: string };

export function applyAudioSession(nav: Navigator, kind: SessionKind): boolean {
  if (!('audioSession' in nav)) return false;
  // SAFETY: the `in` check establishes the Audio Session API. The DOM lib omits it.
  const session = (nav as Navigator & { audioSession?: AudioSession }).audioSession;
  if (session === undefined) return false;
  session.type = kind;
  return true;
}
