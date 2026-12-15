'use client';

import { useEffect, useRef, useState } from 'react';

import type { HomePayload } from '../../../lib/desk-v2/live/project';
import type * as LookModule from '../../../lib/desk-v2/look';
import { WaterlineHome } from '../shell/home';
import { useLive } from './use-live';

type LookKit = { readonly mod: typeof LookModule; readonly look: LookModule.Look | null };

/** The look module (and its Zod parse) loads after first paint; the live read waits for it so it can ask for ?since. */
function useLookKit(): LookKit | null {
  const [kit, setKit] = useState<LookKit | null>(null);
  useEffect(() => {
    let alive = true;
    void import('../../../lib/desk-v2/look').then((mod) => {
      if (!alive) return;
      let look: LookModule.Look | null = null;
      try {
        look = mod.parseLook(window.localStorage.getItem(mod.LOOK_KEY));
      } catch {
        look = null;
      }
      setKit({ mod, look });
    });
    return () => {
      alive = false;
    };
  }, []);
  return kit;
}

/**
 * The v2 home on live data. First paint is the stored snapshot (static export);
 * then /api/desk/v2/home answers with the live bundle and the "since you
 * looked" events after this browser's last look. The look itself is written
 * only from a live read, when the page goes out of view.
 */
export function LiveHome({ initial, steward }: { readonly initial: HomePayload; readonly steward: string }) {
  const kit = useLookKit();
  const look = kit?.look ?? null;
  const path = kit === null ? null : '/api/desk/v2/home' + (look === null ? '' : '?since=' + encodeURIComponent(look.at));
  const live = useLive<HomePayload>(path, initial);
  const data = live.data ?? initial;
  const latest = useRef<HomePayload | null>(null);
  const kitRef = useRef<LookKit | null>(null);

  useEffect(() => {
    kitRef.current = kit;
  }, [kit]);

  useEffect(() => {
    latest.current = live.state === 'live' ? live.data : null;
  }, [live]);

  useEffect(() => {
    function remember() {
      const current = latest.current;
      const mod = kitRef.current?.mod;
      if (current === null || mod === undefined) return;
      try {
        window.localStorage.setItem(mod.LOOK_KEY, JSON.stringify(mod.lookOf(current.home, new Date().toISOString())));
      } catch {
        // storage full or blocked: the next visit says "no prior look", which is true
      }
    }
    function onVisibility() {
      if (document.visibilityState === 'hidden') remember();
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', remember);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', remember);
    };
  }, []);

  const diff = live.state === 'live' && kit !== null ? kit.mod.diffLook(look, data.home) : null;
  return (
    <WaterlineHome
      home={data.home}
      steward={steward}
      firstSession={data.firstSession}
      liveState={live.state}
      diff={diff}
    />
  );
}
