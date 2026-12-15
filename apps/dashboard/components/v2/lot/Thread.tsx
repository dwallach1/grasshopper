'use client';

import { useEffect, useId, useRef, useState } from 'react';

import type { Traced } from '../../../lib/desk-v2/types';
import { proofOf, useHold, type FigureProof } from '../figure/figure';
import { pacificDate, plainPercent, unsignedMoney } from '../figure/format';
import type { HistoryPoint } from './model';
import styles from './lot.module.css';
import { levelY, threadGeometry, type ThreadGeometry, type ThreadPoint, type Tone } from './thread-layout';

const TONE = {
  lumen: 'var(--lumen)',
  neutral: 'var(--neutral-tip)',
  ember: 'var(--ember)',
  hot: 'var(--ember-hot)',
  signal: 'var(--signal)',
} satisfies Record<Tone, string>;

export type ThreadProps = {
  readonly symbol: string;
  readonly history: readonly HistoryPoint[];
  /** Percent distance at average cost against today's line. Negative = cost under the line (locked profit). */
  readonly costPct: Traced<number>;
  readonly cost: Traced<number>;
  readonly line: Traced<number>;
  readonly height: number;
  readonly wide: boolean;
  /** Closed history: no tip bead, no breath, no live words. */
  readonly closed?: boolean;
  readonly onProof: (proof: FigureProof) => void;
};

function useWidth(): [React.RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (node === null) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined && next > 0) setWidth(Math.round(next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** The thread up close: distance to the line by session. The water is the line; it is always in frame. */
export function Thread({ symbol, history, costPct, cost, line, height, wide, closed = false, onProof }: ThreadProps) {
  const [ref, width] = useWidth();
  const cp = costPct.value;
  const extras = cp !== null && cp > 0 ? [cp] : [];
  const geometry = width === null ? null : threadGeometry(history, { width, height, wide }, extras);
  return (
    <div
      ref={ref}
      className={styles.thread}
      style={{ height }}
      data-region="thread"
      data-lot-thread={symbol}
      data-closed={closed ? 'true' : 'false'}
      role="img"
      aria-label={summary(symbol, history, closed)}
    >
      {geometry === null ? null : (
        <Picture geometry={geometry} history={history} symbol={symbol} cost={cost} costPct={costPct} line={line} closed={closed} onProof={onProof} />
      )}
    </div>
  );
}

function summary(symbol: string, history: readonly HistoryPoint[], closed: boolean): string {
  const last = history.at(-1);
  const d = last?.distance.value ?? null;
  if (closed) return symbol + ' closed lot: ' + String(history.length) + ' stored sessions of distance to its line.';
  if (last === undefined || d === null) return symbol + ': distance to the line, no signal.';
  return symbol + ': ' + plainPercent(d) + ' above its line at the ' + pacificDate(last.session) + ' close, ' + String(history.length) + ' stored sessions.';
}

function Picture({
  geometry,
  history,
  symbol,
  cost,
  costPct,
  line,
  closed,
  onProof,
}: {
  readonly geometry: ThreadGeometry;
  readonly history: readonly HistoryPoint[];
  readonly symbol: string;
  readonly cost: Traced<number>;
  readonly costPct: Traced<number>;
  readonly line: Traced<number>;
  readonly closed: boolean;
  readonly onProof: (proof: FigureProof) => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { width, height, waterY, top, left, right, points, paths, reflections, grid, gaps, moves, tip } = geometry;
  const band = Math.max(0, width - left - right + 12);
  const tipTone = closed || tip === null ? 'neutral' : tip.tone;
  const near = !closed && tip !== null && tip.d !== null && tip.d < 2;
  const breath = !closed && tip !== null && tip.d !== null && tip.d >= 0 && tip.d < 1;
  const cp = costPct.value;
  const costY = cp === null ? null : levelY(geometry, cp);
  const first = points[0];
  const last = points.at(-1);
  const stops = points.filter((point) => point.y !== null);
  const lineLabel = line.value === null ? null : unsignedMoney(line.value);

  return (
    <>
      <svg className={styles.threadSvg} width={width} height={height} viewBox={'0 0 ' + String(width) + ' ' + String(height)} aria-hidden="true">
        <defs>
          <linearGradient id={id + 'sky'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--abyss)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--sea)" stopOpacity="1" />
          </linearGradient>
          <linearGradient id={id + 'water'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--sea)" />
            <stop offset="1" stopColor="var(--abyss)" />
          </linearGradient>
          <linearGradient id={id + 'thread'} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={width} y2="0">
            {stops.length === 0 ? <stop offset="0" stopColor="var(--text-2)" /> : null}
            {stops.map((point) => (
              <stop key={point.session} offset={(point.x / width).toFixed(4)} stopColor={closed ? 'var(--text-2)' : TONE[point.tone]} />
            ))}
          </linearGradient>
          <linearGradient id={id + 'fade'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="white" stopOpacity="0.5" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id={id + 'reflect'}>
            <rect x="0" y={waterY} width={width} height={height - waterY} fill={'url(#' + id + 'fade)'} />
          </mask>
          <radialGradient id={id + 'stain'}>
            <stop offset="0" stopColor={TONE[tipTone]} stopOpacity="0.5" />
            <stop offset="1" stopColor={TONE[tipTone]} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id + 'halo'}>
            <stop offset="0" stopColor={TONE[tipTone]} stopOpacity="0.55" />
            <stop offset="0.4" stopColor={TONE[tipTone]} stopOpacity="0.16" />
            <stop offset="1" stopColor={TONE[tipTone]} stopOpacity="0" />
          </radialGradient>
          <pattern id={id + 'hatch'} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="1" height="6" fill="white" fillOpacity="0.14" />
          </pattern>
          <linearGradient id={id + 'gold'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--gold)" stopOpacity="0.26" />
            <stop offset="1" stopColor="var(--gold)" stopOpacity="0.04" />
          </linearGradient>
          <filter id={id + 'glow'} x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
          <filter id={id + 'soft'} x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
          <filter id={id + 'grain'} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.05 0" />
          </filter>
        </defs>

        <rect x="0" y="0" width={width} height={waterY} fill={'url(#' + id + 'sky)'} />
        <rect x="0" y={waterY} width={width} height={height - waterY} fill={'url(#' + id + 'water)'} />

        {grid.map((row) => (
          <line key={row.d} x1={left} x2={left + band} y1={row.y} y2={row.y} className={styles.grid} />
        ))}

        {gaps.map((gap) => (
          <rect key={'gap' + gap.from} x={gap.x0} y={top} width={Math.max(0, gap.x1 - gap.x0)} height={waterY - top} fill={'url(#' + id + 'hatch)'} />
        ))}

        {cp !== null && costY !== null && cp > 0 ? (
          <line x1={left} x2={left + band} y1={costY} y2={costY} className={styles.costLine} />
        ) : null}
        {cp !== null && costY !== null && cp < 0 ? (
          <rect x={left} y={waterY} width={band} height={Math.max(0, costY - waterY)} fill={'url(#' + id + 'gold)'} />
        ) : null}

        {points.map((point) =>
          point.lowY !== null && point.highY !== null ? (
            <line
              key={'wick' + point.session}
              x1={point.x}
              x2={point.x}
              y1={point.highY}
              y2={point.lowY}
              className={styles.wick}
              data-near={!closed && point.lowD !== null && point.lowD < 1 ? 'true' : undefined}
            />
          ) : null,
        )}

        <g mask={'url(#' + id + 'reflect)'} opacity={closed ? 0.25 : 0.55}>
          {reflections.map((path) => (
            <path key={'r' + path} d={path} fill="none" stroke={'url(#' + id + 'thread)'} strokeWidth="2" filter={'url(#' + id + 'soft)'} />
          ))}
        </g>

        {near && tip !== null ? <ellipse cx={tip.x} cy={waterY} rx={Math.min(140, width * 0.22)} ry="16" fill={'url(#' + id + 'stain)'} /> : null}

        <line x1="0" x2={width} y1={waterY} y2={waterY} className={styles.waterGlow} />
        <line x1="0" x2={width} y1={waterY} y2={waterY} className={styles.water} />

        {points
          .filter((point) => point.lineMoved)
          .map((point) => (
            <path key={'notch' + point.session} d={'M' + String(point.x - 4) + ' ' + String(waterY + 9) + ' L' + String(point.x) + ' ' + String(waterY + 3) + ' L' + String(point.x + 4) + ' ' + String(waterY + 9) + ' Z'} className={styles.notch} />
          ))}

        {paths.map((path) => (
          <g key={path}>
            {closed ? null : <path d={path} fill="none" stroke={'url(#' + id + 'thread)'} strokeWidth="7" strokeOpacity="0.38" filter={'url(#' + id + 'glow)'} />}
            <path d={path} fill="none" stroke={'url(#' + id + 'thread)'} strokeWidth={closed ? 1.25 : 1.75} strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ))}

        {points.map((point) =>
          point.y === null || point === tip ? null : (
            <circle key={'b' + point.session} cx={point.x} cy={point.y} r="2.25" fill={closed ? 'var(--text-2)' : TONE[point.tone]} />
          ),
        )}

        {tip !== null && tip.y !== null ? (
          closed ? (
            <circle cx={tip.x} cy={tip.y} r="2.5" fill="var(--text-2)" />
          ) : (
            <g className={breath ? styles.breath : undefined}>
              <circle cx={tip.x} cy={tip.y} r="22" fill={'url(#' + id + 'halo)'} />
              <circle cx={tip.x} cy={tip.y} r="4" fill={TONE[tip.tone]} />
              <circle cx={tip.x} cy={tip.y} r="1.6" fill="white" fillOpacity="0.9" />
            </g>
          )
        ) : null}

        <rect x="0" y="0" width={width} height={height} filter={'url(#' + id + 'grain)'} opacity="0.9" />
      </svg>

      <div className={styles.overlay}>
        {grid.map((row) => (
          <span key={row.d} className={styles.gridLabel} style={{ top: row.y, left: 0, width: left - 10 }}>
            {String(row.d)}%
          </span>
        ))}
        <span className={styles.lineLabel} style={{ top: waterY - 18, right: 0 }} data-near={near ? 'true' : undefined}>
          {closed ? 'line' : 'the line'}
          {lineLabel === null ? null : <b>{lineLabel}</b>}
        </span>
        {cp !== null && costY !== null && cost.value !== null ? (
          <span className={cp < 0 ? styles.goldLabel : styles.costLabel} style={{ top: cp < 0 ? costY - 16 : costY - 16, right: 0 }}>
            {cp < 0 ? 'locked over cost' : 'cost'} <b>{unsignedMoney(cost.value)}</b>
          </span>
        ) : null}
        {gaps.map((gap) => (
          <span key={'ns' + gap.from} className={styles.gapLabel} style={{ left: (gap.x0 + gap.x1) / 2, top: top - 18 }}>
            no line
          </span>
        ))}
        {first === undefined ? null : (
          <span className={styles.sessionLabel} style={{ left: first.x, top: height - 22, transform: 'translateX(-4px)' }}>
            {pacificDate(first.session)}
          </span>
        )}
        {last === undefined || last === first ? null : (
          <span className={styles.sessionLabel} style={{ left: last.x, top: height - 22, transform: 'translateX(-100%) translateX(4px)' }}>
            {pacificDate(last.session)}
          </span>
        )}
        {moves.map((point) => (
            <span key={'mv' + point.session} className={styles.moveLabel} style={{ left: point.x, top: waterY + 12 }}>
              ↑ {unsignedMoney(point.line ?? 0)}
            </span>
        ))}
        {!closed && tip !== null && tip.y !== null && tip.d !== null ? (
          <span className={styles.tipTag} data-tone={tip.tone} style={{ top: tip.y - 10, left: tip.x + 14 }}>
            {plainPercent(tip.d)}
          </span>
        ) : null}
        {points.map((point) => (
          <Hit key={'h' + point.session} point={point} trace={history[point.index]?.distance ?? null} symbol={symbol} y={point.y ?? waterY - 12} onProof={onProof} />
        ))}
      </div>
    </>
  );
}

function Hit({
  point,
  trace,
  symbol,
  y,
  onProof,
}: {
  readonly point: ThreadPoint;
  readonly trace: Traced<number> | null;
  readonly symbol: string;
  readonly y: number;
  readonly onProof: (proof: FigureProof) => void;
}) {
  const hold = useHold(() => {
    if (trace !== null) onProof(proofOf(symbol + ' ' + point.session, trace));
  });
  return (
    <button
      type="button"
      className={styles.hit}
      style={{ left: point.x - 14, top: y - 14 }}
      aria-label={pacificDate(point.session) + ': ' + (point.d === null ? 'no signal' : plainPercent(point.d) + ' above the line')}
      data-session={point.session}
      {...hold}
    />
  );
}
