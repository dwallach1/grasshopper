import { notFound } from 'next/navigation';

import { LetterView } from '../../../../components/v2/letter/LetterView';
import { buildLetter, letterDates } from '../../../../components/v2/letter/model';
import { loadDesk } from '../../../../components/v2/lot/data';

export const dynamic = 'force-static';
export const dynamicParams = false;

type Params = { params: Promise<{ date: string }> };

export function generateStaticParams(): { date: string }[] {
  const desk = loadDesk();
  if (desk === null) return [];
  return letterDates(desk.snap).map((date) => ({ date }));
}

export async function generateMetadata({ params }: Params) {
  const { date } = await params;
  return {
    title: 'Letter ' + date + ' · Orrery',
    description: 'The evening letter, from the stored row. Every bound number is provable.',
    openGraph: { images: [{ url: '/letter/' + date + '/og', width: 1200, height: 630 }] },
  };
}

/** Nightfall letter (bible §4 M3, §5.1 /letter/[date]). */
export default async function LetterPage({ params }: Params) {
  const { date } = await params;
  const desk = loadDesk();
  if (desk === null) notFound();
  const model = buildLetter(desk.bundle, desk.snap, desk.home, date);
  if (model === null) notFound();
  return <LetterView model={model} context={{ steward: 'QUANTANAMO', last4: desk.home.last4, lightAge: desk.home.market.lightAge }} />;
}
