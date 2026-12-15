import { Tide } from '../../../components/v2/tide/Tide';
import history from '../../../components/v2/tide/__fixtures__/tide-history-2026-12-14.json';
import { buildTidePack, parseTideHistory, sessionForDate } from '../../../components/v2/tide/model';
import '../../../components/v2/tide/tide.css';
import fixture from '../../../lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildHome, parseDeskText } from '../../../lib/desk-v2';

export const metadata = {
  title: 'The Tide · Orrery',
  description: 'The whole book, every stored session, in 45 seconds.',
};

type Search = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * The Tide on stored history: book_daily_state, trade_outcomes, benchmark_closes,
 * agent_narration and daily_letter, read-only from the ledger into a fixture
 * (components/v2/tide/__fixtures__). The landing numbers come from lib/desk-v2's
 * selectors on the same 2026-12-14 desk snapshot the home uses.
 * ?d=YYYY-MM-DD (or ?at=) opens paused on that stored session. ?play=1 starts the replay.
 */
export default async function TidePage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const parsed = parseDeskText(JSON.stringify(fixture));
  const stored = parseTideHistory(JSON.stringify(history));
  const pack = stored === null ? null : buildTidePack(stored);
  if (!parsed.ok || pack === null || pack.sessions.length === 0) {
    return (
      <main className="v2-frame v2-empty" data-orrery-route="tide">
        <span className="v2-hatch-label">no signal</span>
        <p>No stored sessions to replay.{parsed.ok ? '' : ' ' + parsed.reason}</p>
      </main>
    );
  }
  const bundle = parsed.bundle;
  const now = bundle.generatedAt ?? bundle.book?.observedAt ?? new Date(0).toISOString();
  const home = buildHome(bundle, { now, lastSeenAt: null });
  const asked = one(params.d) ?? one(params.at);
  const found = sessionForDate(pack, asked);
  const missedDate = asked !== null && found === null ? asked : asked !== null && found !== null && pack.sessions[found]?.date !== asked ? asked : null;
  return (
    <div data-orrery-route="tide">
      <Tide
        pack={pack}
        dayOne={home.dayOne}
        steward="QUANTANAMO"
        last4={bundle.book?.last4 ?? null}
        initialIndex={found}
        missedDate={missedDate}
        autoplay={one(params.play) === '1'}
      />
    </div>
  );
}
