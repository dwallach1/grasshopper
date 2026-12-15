import { formatPtClock } from '../../../lib/desk-v2/clock';
import type { Traced, VoiceRow } from '../../../lib/desk-v2/types';

import { NoSignal } from '../truth/NoSignal';
import { TruthTarget } from '../truth/TruthTarget';

/**
 * Stored sentences, newest first. WS4 owns the type-in reveal.
 * This row only shows the text the ledger stored.
 */
export function VoiceLines({
  rows,
  proved,
  onProve,
}: {
  rows: readonly VoiceRow[];
  proved: Traced<number | string> | null;
  onProve: (traced: Traced<number | string>, display: string | null) => void;
}) {
  if (rows.length === 0) return <NoSignal reason="not_stored" />;
  return (
    <section className="wl-voice" aria-label="Voice">
      {rows.slice(0, 2).map((row) => {
        const when = formatPtClock(row.at);
        const hot = proved !== null && proved.row_id === row.traced.row_id && proved.field === row.traced.field;
        return (
          <TruthTarget key={`${row.at}-${row.traced.row_id}`} traced={row.traced} hot={hot} label="voice" display={row.text} onProve={onProve}>
            <article>
              <i aria-hidden="true">{row.glyph}</i>
              <div>
                <p>{row.text}</p>
                {when ? <time dateTime={row.at}>{when}</time> : <NoSignal reason="not_stored" />}
              </div>
            </article>
          </TruthTarget>
        );
      })}
    </section>
  );
}
