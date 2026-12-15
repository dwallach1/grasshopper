import { LiveMind } from '../../../components/v2/live/LiveMind';
import '../../../components/v2/mind/mind.css';
import { mindPayload } from '../../../lib/desk-v2/live/project';
import { SNAPSHOT, snapshotDesk } from '../../../lib/desk-v2/live/snapshot';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Mind · Orrery',
  description: 'What the agent believes, has tested and has learned. Every line is a stored row.',
};

/** Mind on stored rows (theses, belief_updates, strategy_tests, research_lessons); snapshot first paint, then live. */
export default function MindPage() {
  const desk = snapshotDesk();
  return <LiveMind initial={desk === null ? null : mindPayload(desk, SNAPSHOT)} />;
}
