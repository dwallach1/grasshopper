'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

function tuneOpen(): boolean {
  return new URLSearchParams(window.location.search).get('tune') === '1';
}

function tuneClosed(): boolean {
  return false;
}

function subscribeTune(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
}

/**
 * Dev color tuner. Open with ?tune=1. Nothing here is shown in the product.
 */
export function TokenTuner() {
  const open = useSyncExternalStore(subscribeTune, tuneOpen, tuneClosed);
  const [hue, setHue] = useState(255);
  const [light, setLight] = useState(0.586);

  useEffect(() => {
    if (!open) return;
    const root = document.querySelector('.v2-root');
    if (!(root instanceof HTMLElement)) return;
    root.style.setProperty('--text-3', `oklch(${light} 0.012 ${hue})`);
    root.style.setProperty('--abyss', `oklch(0.115 0.012 ${hue})`);
    root.style.setProperty('--sea', `oklch(0.145 0.014 ${hue})`);
  }, [open, hue, light]);

  if (!open) return null;

  return (
    <form className="v2-command" style={{ position: 'fixed', left: 16, bottom: 16, zIndex: 40, width: 240 }}>
      <label>
        Hue {hue}
        <input type="range" min={200} max={280} value={hue} onChange={(event) => setHue(Number(event.target.value))} />
      </label>
      <label>
        Text 3 {light.toFixed(3)}
        <input
          type="range"
          min={0.5}
          max={0.8}
          step={0.002}
          value={light}
          onChange={(event) => setLight(Number(event.target.value))}
        />
      </label>
    </form>
  );
}
