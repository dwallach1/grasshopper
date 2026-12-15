import { LiveLot } from '../../../../components/v2/live/LiveLot';
import { lotSymbols } from '../../../../components/v2/lot/model';
import { lotPayload } from '../../../../lib/desk-v2/live/project';
import { SNAPSHOT, snapshotDesk } from '../../../../lib/desk-v2/live/snapshot';

export const dynamic = 'force-static';
export const dynamicParams = false;

type Params = { params: Promise<{ symbol: string }> };

export function generateStaticParams(): { symbol: string }[] {
  const desk = snapshotDesk();
  if (desk === null) return [];
  return lotSymbols(desk.bundle, desk.snap).map((symbol) => ({ symbol }));
}

export async function generateMetadata({ params }: Params) {
  const { symbol } = await params;
  return {
    title: symbol.toUpperCase() + ' · Orrery',
    description: 'One lot up close: distance to its line, every figure a stored value.',
  };
}

/**
 * One lot up close (bible §4 M4, §5.1 /lot/[symbol]). First paint is the stored
 * snapshot; the client reads the live lot. Closed lots render as closed history;
 * PLTR never has a page. Newer symbols reach the /lot shell (app/(v2)/lot/page.tsx).
 */
export default async function LotPage({ params }: Params) {
  const { symbol } = await params;
  const desk = snapshotDesk();
  const initial = desk === null ? null : lotPayload(desk, symbol, SNAPSHOT);
  return <LiveLot initial={initial} symbol={symbol.toUpperCase()} />;
}
