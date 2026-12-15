import history from '../../../components/v2/mind/__fixtures__/mind-2026-12-14.json';
import { Mind } from '../../../components/v2/mind/Mind';
import { buildMind, parseMindHistory } from '../../../components/v2/mind/model';
import '../../../components/v2/mind/mind.css';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Mind · Orrery',
  description: 'What the agent believes, has tested and has learned. Every line is a stored row.',
};

/**
 * Mind on stored rows: theses, belief_updates, strategy_tests and research_lessons,
 * read-only from the ledger into a fixture (components/v2/mind/__fixtures__).
 */
export default function MindPage() {
  const parsed = parseMindHistory(JSON.stringify(history));
  if (parsed === null) {
    return (
      <main className="v2-frame v2-empty" data-orrery-route="mind">
        <span className="v2-hatch-label">no signal</span>
        <p>The stored research rows did not parse.</p>
      </main>
    );
  }
  const model = buildMind(parsed);
  return (
    <div data-orrery-route="mind">
      <Mind model={model} steward="QUANTANAMO" />
    </div>
  );
}
