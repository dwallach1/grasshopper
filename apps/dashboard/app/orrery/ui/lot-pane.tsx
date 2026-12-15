'use client';

import type { LotStory, Proof } from './model';
import { signedPctPoints, signedUsd, sparkline, usd } from './format';
import { narrationGlyph } from './model';
import { Num } from './num';

export function LotPane({ story }: { story: LotStory | null }) {
  if (!story) {
    return (
      <section>
        <h2 className="pane-title">Lot</h2>
        <p className="voice">This lot is not in the stored marks.</p>
      </section>
    );
  }
  const closes = story.marks.map((mark) => mark.close);
  const points = sparkline(closes);
  const latest = story.marks[story.marks.length - 1] ?? null;
  const line = latest?.line_price ?? story.risk?.line_price ?? null;
  return (
    <article>
      <h2 className="pane-title">{story.symbol}</h2>
      <p className="meta">{story.risk?.ratchet_stage ?? 'stage not stored'} · {story.risk?.line_reason ?? 'line reason not stored'}</p>
      {points ? (
        <svg className="story-chart" viewBox="0 0 64 16" role="img" aria-label="Stored closes">
          <polyline points={points} />
        </svg>
      ) : (
        <p><i className="nosignal">NO SIGNAL</i></p>
      )}
      <div className="chrono-figures">
        <p>
          <span className="meta">Close</span><br />
          <Num proof={markProof('Close', latest?.close ?? null, story.lotId, latest?.session_date ?? null, 'usd')} />
        </p>
        <p>
          <span className="meta">Line</span><br />
          <Num proof={markProof('Line', line, story.lotId, story.risk?.changed_at ?? latest?.session_date ?? null, 'usd')} />
        </p>
        <p>
          <span className="meta">From line</span><br />
          <Num proof={markProof('Distance', latest?.distance_to_stop_pct ?? null, story.lotId, latest?.session_date ?? null, 'pct')} />
        </p>
        <p>
          <span className="meta">Unrealized</span><br />
          <Num proof={markProof('Unrealized', latest?.unrealized_pnl ?? null, story.lotId, latest?.session_date ?? null, 'signed')} />
        </p>
      </div>
      <h3 className="pane-title">Ratchet</h3>
      {story.log.length === 0 ? <p className="meta">No ratchet log stored.</p> : null}
      <ul className="stream">
        {story.log.map((row) => (
          <li key={`${row.lot_id}:${row.session_date}`}>
            <span className="glyph">○</span>
            <p>{row.session_date} · {row.ratchet_stage}{row.line_price === null ? '' : ` · line ${usd(row.line_price)}`}</p>
          </li>
        ))}
      </ul>
      <h3 className="pane-title">Decisions</h3>
      {story.events.length === 0 ? <p className="meta">No timeline rows stored.</p> : null}
      <ul className="stream">
        {story.events.map((row) => (
          <li key={`${row.ref_id}:${row.at}`}>
            <span className="glyph">{row.kind === 'pass' ? '✕' : '○'}</span>
            <p>{row.action}{row.detail ? ` — ${row.detail}` : ''}</p>
          </li>
        ))}
      </ul>
      <h3 className="pane-title">In its words</h3>
      {story.notes.length === 0 ? <p className="meta">No narration stored for this name.</p> : null}
      <ul className="stream">
        {story.notes.map((row) => (
          <li key={row.id || row.ts}>
            <span className="glyph">{narrationGlyph(row.kind)}</span>
            <p>{row.text}</p>
          </li>
        ))}
      </ul>
    </article>
  );
}

function markProof(
  label: string,
  value: number | null,
  row: string,
  asOf: string | null,
  format: 'usd' | 'pct' | 'signed',
): Proof {
  let valueText = 'NO SIGNAL';
  if (value !== null && format === 'usd') valueText = usd(value);
  if (value !== null && format === 'pct') valueText = signedPctPoints(value);
  if (value !== null && format === 'signed') valueText = signedUsd(value);
  return {
    label,
    valueText,
    table: 'lot_daily_marks',
    row,
    asOf,
    missing: value === null ? 'not_stored' : null,
  };
}
