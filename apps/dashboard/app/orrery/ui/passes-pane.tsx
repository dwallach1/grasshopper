'use client';

import { signedPctPoints } from './format';
import type { PassTally, Proof } from './model';
import { Num } from './num';

export function PassesPane({ tally, missing }: { tally: PassTally; missing: string | null }) {
  if (missing && tally.rows.length === 0) {
    return (
      <section>
        <h2 className="pane-title">Passes</h2>
        <p><i className="nosignal">NO SIGNAL</i></p>
        <p className="meta">{missing}</p>
      </section>
    );
  }
  const netProof: Proof = {
    label: 'Net move',
    valueText: tally.netMovePct === null ? 'NO SIGNAL' : signedPctPoints(tally.netMovePct, 1),
    table: 'v_decision_timeline',
    row: tally.month,
    asOf: tally.month,
    missing: tally.netMovePct === null ? 'not_stored' : null,
  };
  return (
    <section className="passes">
      <h2 className="pane-title">Passes · {tally.month || 'month not stored'}</h2>
      <p className="meta">
        {String(tally.saves)} saves · {String(tally.misses)} misses
        {tally.unclassified ? ` · ${String(tally.unclassified)} unmarked` : ''}
        {' · net move '}
        <Num proof={netProof} />
      </p>
      {tally.rows.length === 0 ? <p className="voice">No passes stored.</p> : null}
      {tally.rows.map((row) => (
        <article key={`${row.id}:${row.at}`} className="pass">
          <i className={row.verdict === 'save' ? 'mark-up' : row.verdict === 'miss' ? 'mark-down' : 'nosignal'} aria-hidden="true" />
          <div>
            <strong>{row.symbol ?? 'Unnamed'}</strong>
            <p className="why">{row.reason ?? 'Pass reason not stored.'}</p>
            <p className="meta">
              {row.at.slice(0, 10)}
              {row.laterSessions ? ` · +${String(row.laterSessions)} sessions` : ''}
            </p>
          </div>
          <Num proof={moveProof(row)} />
        </article>
      ))}
    </section>
  );
}

function moveProof(row: PassTally['rows'][number]): Proof {
  return {
    label: row.symbol ?? 'Pass',
    valueText: row.movePct === null ? 'NO SIGNAL' : signedPctPoints(row.movePct, 1),
    table: row.source,
    row: row.id,
    asOf: row.at,
    missing: row.movePct === null ? 'not_stored' : null,
  };
}
