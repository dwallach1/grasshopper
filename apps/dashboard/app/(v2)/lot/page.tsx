import { LiveLot } from '../../../components/v2/live/LiveLot';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Lot · Orrery',
  description: 'One lot up close: distance to its line, every figure a stored value.',
};

/**
 * Lot shell for symbols newer than the last deploy: the Worker serves this page
 * for /lot/SYMBOL when no prebuilt page exists, and the client reads the symbol
 * from the path (or ?s=) and the lot from /api/desk/v2/lot.
 */
export default function LotShellPage() {
  return <LiveLot initial={null} symbol={null} />;
}
