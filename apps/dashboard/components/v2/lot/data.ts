import fixture from '../../../lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildHome, parseDeskText } from '../../../lib/desk-v2';
import type { DeskBundle } from '../../../lib/desk-v2';
import type { HomeModel } from '../../../lib/desk-v2/types';
import extrasFixture from './__fixtures__/lot-extras-2026-12-14.json';
import { parseLotExtras, parseLotSnapshot, type LotExtras, type LotSnapshot } from './snapshot';

export type DeskSource = {
  readonly bundle: DeskBundle;
  readonly snap: LotSnapshot;
  readonly extras: LotExtras;
  readonly home: HomeModel;
};

/**
 * The 2026-12-14 desk snapshot (the same fixture the v2 home renders) plus the
 * read-only extras fixture. Market state is read at the snapshot's own
 * generated_at, so no page claims a fresher instant than its data.
 */
export function loadDesk(): DeskSource | null {
  const text = JSON.stringify(fixture);
  const parsed = parseDeskText(text);
  if (!parsed.ok) return null;
  const bundle = parsed.bundle;
  const now = bundle.generatedAt ?? bundle.book?.observedAt ?? new Date(0).toISOString();
  return {
    bundle,
    snap: parseLotSnapshot(text),
    extras: parseLotExtras(JSON.stringify(extrasFixture)),
    home: buildHome(bundle, { now, lastSeenAt: null }),
  };
}
