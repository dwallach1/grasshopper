import { pacificStamp } from '../figure/format';
import type { LiveState } from './use-live';

/**
 * The one word that says where the numbers on screen came from.
 * live: nothing extra (the light age already speaks). snapshot: the static
 * first paint, while the live read is in flight. failed: the read failed and
 * the page is showing the stored snapshot, dated.
 */
export function LiveStatus({ state, generatedAt }: { readonly state: LiveState; readonly generatedAt: string | null }) {
  if (state === 'live') return <span className="v2-live" data-live="live" aria-label="Live ledger read" />;
  if (state === 'snapshot') {
    return (
      <span className="v2-live" data-live="snapshot" role="status">
        <span className="v2-live-reading">reading the ledger</span>
      </span>
    );
  }
  return (
    <span className="v2-live" data-live="failed" role="status">
      <span className="v2-hatch-label">no signal</span>
      <span>live read failed{generatedAt === null ? '' : ' · showing ' + pacificStamp(generatedAt)}</span>
    </span>
  );
}
