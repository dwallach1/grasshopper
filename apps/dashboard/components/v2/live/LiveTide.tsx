'use client';

import type { TidePayload } from '../../../lib/desk-v2/live/project';
import { sessionForDate } from '../tide/play';
import { Tide } from '../tide/Tide';
import { LiveStatus } from './LiveStatus';
import { useLive } from './use-live';
import { Waiting } from './Waiting';
import { queryParam, useLocationKey } from './location';

/** The Tide. ?d=YYYY-MM-DD (or ?at=) opens paused on that stored session; ?play=1 starts the replay. Read on the client so the page stays static. */
export function LiveTide({ initial }: { readonly initial: TidePayload | null }) {
  const key = useLocationKey();
  const live = useLive<TidePayload>('/api/desk/v2/tide', initial, { refresh: false });
  const data = live.data;
  if (data === null) return <Waiting route="tide" failed={live.state === 'failed'} what="the stored sessions" />;
  const asked = queryParam(key, 'd') ?? queryParam(key, 'at');
  const found = sessionForDate(data.pack, asked);
  const missedDate = asked !== null && (found === null || data.pack.sessions[found]?.date !== asked) ? asked : null;
  return (
    <div data-orrery-route="tide" data-live-state={live.state}>
      <Tide
        key={key + ':' + live.state}
        pack={data.pack}
        dayOne={data.dayOne}
        steward="QUANTANAMO"
        last4={data.last4}
        initialIndex={found}
        missedDate={missedDate}
        autoplay={queryParam(key, 'play') === '1'}
        status={<LiveStatus state={live.state} generatedAt={data.generatedAt} />}
      />
    </div>
  );
}
