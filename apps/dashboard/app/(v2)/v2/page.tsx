import { WaterlineHome } from '../../../components/v2/shell/home';
import fixture from '../../../lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildHome, parseDeskText } from '../../../lib/desk-v2';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Orrery',
  description: 'Distance to the line. Every figure is a stored value.',
};

/**
 * The v2 home on the trimmed 2026-12-14 desk snapshot (lib/desk-v2 fixture).
 * Market state and light age are read at the snapshot's own generated_at so the
 * page never claims a fresher instant than the data. Live wiring to
 * /api/desk/home comes when David has seen the screenshots and `/` flips.
 */
export default function V2HomePage() {
  const parsed = parseDeskText(JSON.stringify(fixture));
  if (!parsed.ok) {
    return (
      <main className="v2-frame v2-empty">
        <span className="v2-hatch-label">no signal</span>
        <p>The desk snapshot did not parse: {parsed.reason}</p>
      </main>
    );
  }
  const bundle = parsed.bundle;
  const now = bundle.generatedAt ?? bundle.book?.observedAt ?? new Date(0).toISOString();
  const home = buildHome(bundle, { now, lastSeenAt: null });
  const days = bundle.bookDaily.filter((row) => row.steward === 'quantanamo').map((row) => row.sessionDate).sort();
  return <WaterlineHome home={home} steward="QUANTANAMO" firstSession={days[0] ?? null} />;
}
