import { LiveLetter } from '../../../../components/v2/live/LiveLetter';
import { letterDatesOf, letterPayload } from '../../../../lib/desk-v2/live/project';
import { SNAPSHOT, snapshotDesk } from '../../../../lib/desk-v2/live/snapshot';

export const dynamic = 'force-static';
export const dynamicParams = false;

type Params = { params: Promise<{ date: string }> };

export function generateStaticParams(): { date: string }[] {
  const desk = snapshotDesk();
  if (desk === null) return [];
  return letterDatesOf(desk).map((date) => ({ date }));
}

export async function generateMetadata({ params }: Params) {
  const { date } = await params;
  return {
    title: 'Letter ' + date + ' · Orrery',
    description: 'The evening letter, from the stored row. Every bound number is provable.',
    openGraph: { images: [{ url: '/letter/' + date + '/og', width: 1200, height: 630 }] },
  };
}

/** Nightfall letter (bible §4 M3, §5.1 /letter/[date]). Snapshot first paint, then the live row. */
export default async function LetterPage({ params }: Params) {
  const { date } = await params;
  const desk = snapshotDesk();
  const initial = desk === null ? null : letterPayload(desk, date, SNAPSHOT);
  return <LiveLetter initial={initial} date={date} />;
}
