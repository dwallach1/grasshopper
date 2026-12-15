'use client';

import type { MindPayload } from '../../../lib/desk-v2/live/project';
import { Mind } from '../mind/Mind';
import { LiveStatus } from './LiveStatus';
import { useLive } from './use-live';
import { Waiting } from './Waiting';

export function LiveMind({ initial }: { readonly initial: MindPayload | null }) {
  const live = useLive<MindPayload>('/api/desk/v2/mind', initial, { refresh: false });
  const data = live.data;
  if (data === null) return <Waiting route="mind" failed={live.state === 'failed'} what="the research rows" />;
  return (
    <div data-orrery-route="mind" data-live-state={live.state}>
      <Mind model={data.model} steward="QUANTANAMO" status={<LiveStatus state={live.state} generatedAt={data.generatedAt} />} />
    </div>
  );
}
