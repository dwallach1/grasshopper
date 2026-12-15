import { formatPtWhen, lightAge, instantMs } from '../../../lib/desk-v2/clock';
import type { Traced } from '../../../lib/desk-v2/types';

import { NoSignal } from './NoSignal';

export function TruthCard({
  traced,
  display,
  now,
  lightX,
}: {
  traced: Traced<number | string>;
  display: string | null;
  now: string;
  lightX: string;
}) {
  const value = traced.value === null ? null : display;
  const observed = formatPtWhen(traced.observed_at);
  const age = lightAge(instantMs(traced.observed_at) ?? Number.NaN, instantMs(now) ?? Number.NaN);
  // SAFETY: React.CSSProperties has no index for custom properties; --light-x is a percentage string the card's specular reads.
  return (
    <aside className="wl-card" style={{ ['--light-x' as string]: lightX }} data-truth-card="open">
      <header>{traced.source ?? 'ledger'}.{traced.field ?? 'value'}</header>
      {value === null || traced.value === null ? <NoSignal reason={traced.missing_reason} /> : <strong>{value}</strong>}
      <dl>
        <div>
          <dt>table</dt>
          <dd>{traced.source ?? <NoSignal reason="not_stored" />}</dd>
        </div>
        <div>
          <dt>row</dt>
          <dd>{traced.row_id ?? <NoSignal reason="not_stored" />}</dd>
        </div>
        <div>
          <dt>as of</dt>
          <dd>{observed ?? <NoSignal reason="not_stored" />}</dd>
        </div>
        <div>
          <dt>light age</dt>
          <dd>{age ?? <NoSignal reason="not_stored" />}</dd>
        </div>
        <div>
          <dt>writer</dt>
          <dd>{traced.writer ?? <NoSignal reason="not_stored" />}</dd>
        </div>
      </dl>
    </aside>
  );
}
