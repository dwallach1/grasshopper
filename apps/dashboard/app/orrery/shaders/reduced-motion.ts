'use client';

import { useEffect, useState } from 'react';

import { reducedMotionActive } from './signals';

/**
 * `forced` is the caller's reduced-motion prop.
 * The OS preference also wins, so a gallery cannot animate over a reduce request.
 */
export function useReducedMotion(forced: boolean): boolean {
  const [osPreference, setOsPreference] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setOsPreference(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);
  return reducedMotionActive(forced, osPreference);
}
