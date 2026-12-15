import { LiveTide } from '../../../components/v2/live/LiveTide';
import '../../../components/v2/tide/tide.css';
import { tidePayload } from '../../../lib/desk-v2/live/project';
import { SNAPSHOT, snapshotDesk } from '../../../lib/desk-v2/live/snapshot';

export const dynamic = 'force-static';

export const metadata = {
  title: 'The Tide · Orrery',
  description: 'The whole book, every stored session, in 45 seconds.',
};

/**
 * The Tide on stored history (book_daily_state, trade_outcomes, benchmark_closes,
 * agent_narration, research_lessons, daily_letter). First paint is the stored
 * 2026-12-14 history; the client reads /api/desk/v2/tide (published bundle over
 * the stored rows, by row id). ?d= / ?at= / ?play=1 are read on the client so the
 * page exports statically.
 */
export default function TidePage() {
  const desk = snapshotDesk();
  return <LiveTide initial={desk === null ? null : tidePayload(desk, SNAPSHOT)} />;
}
