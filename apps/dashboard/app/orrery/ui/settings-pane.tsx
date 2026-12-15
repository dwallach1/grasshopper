'use client';

import { useEffect, useState } from 'react';

import { IosHapticSwitch } from '../../../lib/sense/ios-switch';
import { bootSense, readInstalled, senseDesk } from '../../../lib/sense';
import { rememberStore } from '../../../lib/sense/presence';

export function SettingsPane() {
  const [sound, setSound] = useState(false);
  const [haptics, setHaptics] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReduced(media.matches);
      const desk = senseDesk() ?? bootSense(rememberStore(), media.matches);
      setSound(desk.soundEnabled());
      setHaptics(desk.hapticsEnabled());
      const standalone = window.matchMedia('(display-mode: standalone)').matches;
      setInstalled(readInstalled(navigator, standalone));
    };
    media.addEventListener('change', sync);
    const start = window.setTimeout(sync, 0);
    return () => {
      window.clearTimeout(start);
      media.removeEventListener('change', sync);
    };
  }, []);

  return (
    <section className="settings">
      <h2 className="pane-title">Senses</h2>
      <p className="meta">Sound and haptics stay off until you turn them on. Nothing plays by itself.</p>
      <IosHapticSwitch
        label="Heartbeat"
        checked={sound}
        onToggle={(next) => {
          const desk = senseDesk() ?? bootSense(rememberStore(), reduced);
          setSound(desk.setSound(next));
        }}
      />
      <IosHapticSwitch
        label="Haptics"
        checked={haptics}
        onToggle={(next) => {
          const desk = senseDesk() ?? bootSense(rememberStore(), reduced);
          desk.setHaptics(next);
          setHaptics(desk.hapticsEnabled());
        }}
      />
      <p className="meta">System reduced motion {reduced ? 'on' : 'off'}</p>
      <p className="meta">{installed ? 'Home screen' : 'Browser tab'}</p>
      <p className="meta">Push waits on a VAPID public key. None is configured in this desk.</p>
    </section>
  );
}
