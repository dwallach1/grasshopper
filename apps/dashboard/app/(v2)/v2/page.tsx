import { LiveHome } from '../../../components/v2/live/LiveHome';
import { homePayload, STEWARD } from '../../../lib/desk-v2/live/project';
import { SNAPSHOT, snapshotDesk } from '../../../lib/desk-v2/live/snapshot';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Orrery',
  description: 'Distance to the line. Every figure is a stored value.',
};

/**
 * The v2 home. The static first paint is the stored 2026-12-14 snapshot, read at
 * its own generated_at (it never claims a fresher instant than its data). The
 * client then reads /api/desk/v2/home (live ledger) and swaps in place.
 */
export default function V2HomePage() {
  const desk = snapshotDesk();
  if (desk === null) {
    return (
      <main className="v2-frame v2-empty">
        <span className="v2-hatch-label">no signal</span>
        <p>The desk snapshot did not parse.</p>
      </main>
    );
  }
  return <LiveHome initial={homePayload(desk, SNAPSHOT)} steward={STEWARD} />;
}
