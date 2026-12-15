import { LiveLetter } from '../../../components/v2/live/LiveLetter';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Letter · Orrery',
  description: 'The evening letter, from the stored row.',
};

/** Letter shell: the latest stored letter, or ?d=YYYY-MM-DD, or a /letter/DATE newer than the last deploy (via the Worker). */
export default function LetterShellPage() {
  return <LiveLetter initial={null} date={null} />;
}
