'use client';

import { chartDomain, drawdownPercent, finiteCurve, unitSpan, type CurvePoint } from '../../lib/desk-curve';

export type SignedSeries = {
  id: string;
  label: string;
  color: string;
  points: readonly CurvePoint[];
};

const PAD = { top: 16, right: 12, bottom: 22, left: 12 };

function pathFor(
  points: readonly CurvePoint[],
  x: (time: number) => number,
  y: (value: number) => number,
): string {
  return points.map((point, index) => {
    const command = index === 0 ? 'M' : 'L';
    return `${command}${x(point.time).toFixed(1)} ${y(point.value).toFixed(1)}`;
  }).join(' ');
}

function signedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

/**
 * Dark signed chart. The last label is the last ledger point, sign included.
 * Liveline's momentum mode is not used here — it prints the absolute value.
 */
export function SignedCurve({
  series,
  levels,
  emptyText,
  idle = false,
}: {
  series: readonly SignedSeries[];
  /** Positive levels (NAV) used only to shade drawdown from each book's own peak. */
  levels?: readonly SignedSeries[];
  emptyText: string;
  idle?: boolean;
}) {
  const drawn = series
    .map((row) => ({ ...row, points: finiteCurve(row.points) }))
    .filter((row) => row.points.length > 0);
  const bands = (levels ?? [])
    .map((row) => ({ ...row, points: drawdownPercent(row.points) }))
    .filter((row) => row.points.length > 1);
  if (!drawn.length) {
    return <p className="curve-empty">{emptyText}</p>;
  }
  const width = 640;
  const height = 240;
  const times = drawn.flatMap((row) => row.points.map((point) => point.time));
  const values = drawn.flatMap((row) => row.points.map((point) => point.value));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const domain = chartDomain(values);
  if (!domain) return <p className="curve-empty">{emptyText}</p>;
  const x = (time: number) => {
    const span = t1 - t0;
    const along = span > 0 ? (time - t0) / span : 0.5;
    return PAD.left + along * (width - PAD.left - PAD.right);
  };
  const y = (value: number) => {
    const along = unitSpan(value, domain.min, domain.max) ?? 0.5;
    return PAD.top + (1 - along) * (height - PAD.top - PAD.bottom);
  };
  const zero = domain.min < 0 && domain.max > 0 ? y(0) : null;
  return (
    <figure className={`signed-curve${idle ? ' is-idle' : ''}`}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Signed return">
        {zero !== null ? <line className="curve-zero" x1={PAD.left} x2={width - PAD.right} y1={zero} y2={zero} /> : null}
        {drawn.map((row) => (
          <path key={row.id} d={pathFor(row.points, x, y)} fill="none" stroke={row.color} strokeWidth="2" />
        ))}
      </svg>
      <figcaption className="curve-key">
        {drawn.map((row) => {
          const last = row.points[row.points.length - 1];
          return (
            <span key={row.id} style={{ color: row.color }}>
              {row.label} {last ? signedPct(last.value) : ''}
            </span>
          );
        })}
        <span className="curve-missing">SPY not in ledger</span>
      </figcaption>
      {bands.length ? (
        <div className="curve-dd" aria-label="Drawdown from each book's own peak">
          {bands.map((row) => {
            const last = row.points[row.points.length - 1];
            const worst = Math.min(...row.points.map((point) => point.value));
            const fill = last ? Math.min(100, Math.abs(last.value) / Math.max(Math.abs(worst), 0.01) * 100) : 0;
            return (
              <p key={row.id}>
                <i style={{ color: row.color }}>{row.label}</i>
                <span className="curve-dd-track" aria-hidden="true">
                  <span style={{ width: `${fill}%`, background: row.color }} />
                </span>
                <b className="down">{last ? signedPct(last.value) : ''}</b>
              </p>
            );
          })}
        </div>
      ) : null}
    </figure>
  );
}

export function Sparkline({ points, color }: { points: readonly CurvePoint[]; color: string }) {
  const rows = finiteCurve(points);
  if (rows.length < 2) return null;
  const domain = chartDomain(rows.map((point) => point.value));
  if (!domain) return null;
  const t0 = rows[0]?.time ?? 0;
  const t1 = rows[rows.length - 1]?.time ?? t0;
  const d = rows.map((point, index) => {
    const along = t1 > t0 ? (point.time - t0) / (t1 - t0) : 0.5;
    const up = unitSpan(point.value, domain.min, domain.max) ?? 0.5;
    return `${index === 0 ? 'M' : 'L'}${(along * 72).toFixed(1)} ${((1 - up) * 22).toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="spark" viewBox="0 0 72 22" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

const TRACK_LABEL: Record<string, string> = {
  entry: 'entry',
  mark: 'mark',
  line: 'line',
  other: 'other line',
};

export function PriceTrack({ marks }: { marks: readonly { kind: string; price: number; at: number }[] }) {
  if (!marks.length) return null;
  return (
    <span className="price-track" aria-label="Price track">
      <span className="price-track-rail" aria-hidden="true">
        {marks.map((mark) => (
          <i key={`${mark.kind}-${mark.price}`} className={`is-${mark.kind}`} style={{ left: `${mark.at * 100}%` }} />
        ))}
      </span>
      <span className="price-track-labels">
        {marks.map((mark) => (
          <span key={`${mark.kind}-label`} className={`price-track-label is-${mark.kind}`}>
            {TRACK_LABEL[mark.kind] ?? mark.kind}
          </span>
        ))}
      </span>
    </span>
  );
}

export function PnlBars({
  lots,
  format,
}: {
  lots: readonly { name: string; pnl: number }[];
  format: (value: number) => string;
}) {
  if (!lots.length) return <p className="curve-empty">No marked P/L in ledger.</p>;
  const peak = Math.max(...lots.map((row) => Math.abs(row.pnl)), 0);
  return (
    <ul className="pnl-bars" aria-label="P/L by lot">
      {lots.map((row) => (
        <li key={row.name}>
          <b>{row.name}</b>
          <span className="pnl-bar-track" aria-hidden="true">
            <i
              className={row.pnl < 0 ? 'down' : 'up'}
              style={{ width: peak > 0 ? `${(Math.abs(row.pnl) / peak) * 100}%` : '0%' }}
            />
          </span>
          <span className={row.pnl < 0 ? 'down' : row.pnl > 0 ? 'up' : ''}>{format(row.pnl)}</span>
        </li>
      ))}
    </ul>
  );
}
