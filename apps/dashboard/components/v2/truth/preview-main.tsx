'use client';

import { createRoot } from 'react-dom/client';

import fixture from '../../../lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildHome } from '../../../lib/desk-v2/home';
import { parseDeskText } from '../../../lib/desk-v2/parse';

import { TrustGlance } from './TrustGlance';

const NOW = '2026-12-15T03:11:32.234Z';
const LAST_LOOK = '2026-12-14T20:00:00.000Z';

function readHash(): string {
  const hash = globalThis.location?.hash ?? '';
  return hash.replace('#', '') || 'phone';
}

function Preview() {
  const parsed = parseDeskText(JSON.stringify(fixture));
  if (!parsed.ok) return <p>no signal</p>;
  const mode = readHash();
  const missing = mode === 'phone-missing';
  const source = missing ? { ...parsed.bundle, watchdog: null } : parsed.bundle;
  const model = buildHome(source, { now: NOW, lastSeenAt: LAST_LOOK });
  const layout = mode === 'desktop' ? 'desktop' : 'phone';
  const openNav = mode === 'phone-truth' || mode === 'desktop';
  return (
    <TrustGlance model={model} now={NOW} layout={layout} openNav={openNav} />
  );
}

function mount() {
  const root = globalThis.document?.getElementById('root');
  if (!root) return;
  createRoot(root).render(<Preview />);
}

mount();
