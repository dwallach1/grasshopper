'use client';

import type { LetterPayload } from '../../../lib/desk-v2/live/project';
import { LetterView } from '../letter/LetterView';
import { LiveStatus } from './LiveStatus';
import { useLive } from './use-live';
import { Waiting } from './Waiting';
import { pathSegment, queryParam, useLocationKey } from './location';

/** /letter/[date] for a prebuilt date, or the /letter shell (date from the path or ?d=; latest when absent). */
export function LiveLetter({ initial, date }: { readonly initial: LetterPayload | null; readonly date: string | null }) {
  const key = useLocationKey();
  const wanted = date ?? pathSegment(key, 'letter') ?? queryParam(key, 'd');
  const path = key === '' && date === null ? null : '/api/desk/v2/letter' + (wanted === null ? '' : '?date=' + encodeURIComponent(wanted));
  const live = useLive<LetterPayload>(path, initial, { refresh: false });
  const data = live.data;
  if (data === null) return <Waiting route="letter" failed={live.state === 'failed'} what={wanted === null ? 'the latest letter' : 'the letter for ' + wanted} />;
  return (
    <div data-live-state={live.state} data-orrery-route="letter">
      <LetterView model={data.model} context={data.context} status={<LiveStatus state={live.state} generatedAt={data.generatedAt} />} />
    </div>
  );
}
