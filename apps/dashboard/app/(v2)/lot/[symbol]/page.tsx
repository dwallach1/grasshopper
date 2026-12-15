import { notFound } from 'next/navigation';

import { loadDesk } from '../../../../components/v2/lot/data';
import { LotView } from '../../../../components/v2/lot/LotView';
import { buildLotPage, lotSymbols } from '../../../../components/v2/lot/model';

export const dynamic = 'force-static';
export const dynamicParams = false;

type Params = { params: Promise<{ symbol: string }> };

export function generateStaticParams(): { symbol: string }[] {
  const desk = loadDesk();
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

/** One lot up close (bible §4 M4, §5.1 /lot/[symbol]). Closed lots render as closed history; PLTR and unknown symbols 404. */
export default async function LotPage({ params }: Params) {
  const { symbol } = await params;
  const desk = loadDesk();
  if (desk === null) notFound();
  const page = buildLotPage(desk.bundle, desk.snap, desk.extras, symbol);
  if (page === null) notFound();
  return (
    <LotView
      page={page}
      context={{
        steward: 'QUANTANAMO',
        last4: desk.home.last4,
        lightAge: desk.home.market.lightAge,
        marketOpen: desk.home.market.status === 'open',
      }}
    />
  );
}
