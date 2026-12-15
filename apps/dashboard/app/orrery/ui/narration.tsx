'use client';

import type { AgentNarrationRow, OrreryBundle } from '@quantanamo/contracts/orrery';

import { sparkline } from './format';
import { lotStory, narrationGlyph } from './model';

export function NarrationStream({
  rows,
  bundle,
  missing,
  limit = 40,
}: {
  rows: readonly AgentNarrationRow[] | null;
  bundle: OrreryBundle | undefined;
  missing: string | null;
  limit?: number;
}) {
  if (rows === null || missing) {
    return (
      <section>
        <h2 className="pane-title">Voice</h2>
        <p className="voice"><i className="nosignal">NO SIGNAL</i></p>
        <p className="meta">{missing ?? 'not stored'}</p>
      </section>
    );
  }
  if (rows.length === 0) {
    return (
      <section>
        <h2 className="pane-title">Voice</h2>
        <p className="voice">Nothing narrated yet.</p>
      </section>
    );
  }
  const shown = [...rows].slice(0, limit).reverse();
  return (
    <section>
      <h2 className="pane-title">Voice</h2>
      <ol className="stream">
        {shown.map((row) => (
          <NarrationLine key={row.id || row.ts} row={row} bundle={bundle} />
        ))}
      </ol>
    </section>
  );
}

function NarrationLine({ row, bundle }: { row: AgentNarrationRow; bundle: OrreryBundle | undefined }) {
  const story = row.symbol ? lotStory(bundle, row.symbol) : null;
  const closes = (story?.marks ?? []).map((mark) => mark.close);
  const points = sparkline(closes);
  return (
    <li>
      <span className="glyph" aria-hidden="true">{narrationGlyph(row.kind)}</span>
      <div>
        <p>
          {row.symbol ? <a href={story ? `/lot/${story.lotId}` : `/lot/${row.symbol}`}>{row.symbol}</a> : null}
          {row.symbol ? ' ' : null}
          {row.text}
          {points ? (
            <svg className="spark" viewBox="0 0 64 16" aria-hidden="true">
              <polyline points={points} />
            </svg>
          ) : null}
        </p>
        <p className="meta">{row.kind} · {row.ts.slice(0, 16).replace('T', ' ')}</p>
      </div>
    </li>
  );
}
