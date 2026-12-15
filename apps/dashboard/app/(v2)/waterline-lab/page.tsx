import localFont from 'next/font/local';

import fixture from '../../../lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildLots, waterlineOf } from '../../../lib/desk-v2/lots';
import { parseDeskText } from '../../../lib/desk-v2/parse';

import { LabClient } from './LabClient';

const mono = localFont({
  src: '../../../components/v2/waterline/fonts/geist-mono.woff2',
  variable: '--wl-mono',
  display: 'swap',
  weight: '100 900',
});

export const metadata = { title: 'Waterline lab' };

type LabSearch = Promise<{ r?: string; still?: string }>;

/** Dev page: the Waterline on the real 2026-12-14 snapshot. Not linked from the product. */
export default async function WaterlineLab({ searchParams }: { searchParams: LabSearch }) {
  const search = await searchParams;
  const parsed = parseDeskText(JSON.stringify(fixture));
  const lots = parsed.ok ? waterlineOf(buildLots(parsed.bundle)) : [];
  const generated = parsed.ok ? parsed.bundle.generatedAt : null;
  return (
    <main className={mono.variable} data-orrery-lab="waterline">
      <LabClient
        lots={lots}
        generatedAt={generated}
        renderer={search.r === 'canvas' ? 'canvas' : 'auto'}
        still={search.still === '1'}
        reason={parsed.ok ? null : parsed.reason}
      />
    </main>
  );
}
