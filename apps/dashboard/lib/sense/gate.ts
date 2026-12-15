/** Audio stays silent until sound is on, a gesture has run, and the context is running. */

export type Audible = {
  sound: boolean;
  gestured: boolean;
  running: boolean;
};

export function mayPlay(audible: Audible): boolean {
  return audible.sound && audible.gestured && audible.running;
}

/** Boot is the two-second swell. Reduced motion skips it. */
export function mayBoot(audible: Audible, reducedMotion: boolean): boolean {
  return mayPlay(audible) && !reducedMotion;
}
