import deskFixture from '../__fixtures__/desk-2026-12-14.json';
import { FIXTURE_BASES } from './bases';
import { openDesk, type OpenDesk, type V2Options } from './project';

/** The 2026-12-14 desk fixture, opened once. Pages render it as the static first paint (origin "snapshot"). */
export function snapshotDesk(): OpenDesk | null {
  return openDesk(JSON.stringify(deskFixture));
}

export const SNAPSHOT: V2Options = { origin: 'snapshot', now: null, since: null, bases: FIXTURE_BASES };
