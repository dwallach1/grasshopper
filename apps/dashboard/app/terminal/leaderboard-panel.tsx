'use client';

import type { DeskPayload } from '../../lib/ledger-types';
import { FieldView } from './field-view';

export function LeaderboardPanel({
  desk,
  now,
  onOpenTeam,
}: {
  desk: DeskPayload;
  now: number | null;
  onOpenTeam?: (slug: string) => void;
}) {
  return (
    <>
      <FieldView desk={desk} now={now} />
      {onOpenTeam ? (
        <button type="button" className="field-team" onClick={() => onOpenTeam('quantanamo')}>
          Team
        </button>
      ) : null}
    </>
  );
}
