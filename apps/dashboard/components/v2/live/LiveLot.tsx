'use client';

import type { LotPayload } from '../../../lib/desk-v2/live/project';
import { LotView } from '../lot/LotView';
import { LiveStatus } from './LiveStatus';
import { useLive } from './use-live';
import { Waiting } from './Waiting';
import { pathSegment, queryParam, useLocationKey } from './location';

/** /lot/[symbol] for a prebuilt symbol, or the /lot shell for any newer one (symbol from the path or ?s=). */
export function LiveLot({ initial, symbol }: { readonly initial: LotPayload | null; readonly symbol: string | null }) {
  const key = useLocationKey();
  const wanted = (symbol ?? pathSegment(key, 'lot') ?? queryParam(key, 's'))?.toUpperCase() ?? null;
  const live = useLive<LotPayload>(wanted === null ? null : '/api/desk/v2/lot?symbol=' + encodeURIComponent(wanted), initial, { refresh: true });
  const data = live.data;
  if (data === null) return <Waiting route="lot" failed={live.state === 'failed' || (key !== '' && wanted === null)} what={wanted ?? 'this lot'} />;
  return (
    <div data-live-state={live.state} data-orrery-route="lot">
      <LotView page={data.page} context={data.context} status={<LiveStatus state={live.state} generatedAt={data.generatedAt} />} />
    </div>
  );
}
