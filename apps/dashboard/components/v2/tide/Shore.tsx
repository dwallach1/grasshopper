'use client';

import { useCallback, useMemo, useRef } from 'react';

import { spyGhost, type TidePack } from './model';
import { money, sessionDay } from './text';

/**
 * The shore: the book's whole life as one stored NAV per session, the stored
 * high-water mark as a step, SPY over the same dates as a ghost, every stored
 * close as a tick. A scrubbable slider over the same sessions the Tide plays.
 */

type ShoreProps = {
  readonly pack: TidePack;
  readonly playhead: number;
  readonly width: number;
  readonly height: number;
  /** Draw the whole stored path at full strength (reduced motion: a still timeline). */
  readonly full: boolean;
  readonly onScrub: (playhead: number, done: boolean) => void;
  readonly onStep: (delta: number) => void;
};

const PAD_X = 12;
const PAD_TOP = 22;
const PAD_BOTTOM = 18;

export function Shore({ pack, playhead, width, height, full, onScrub, onStep }: ShoreProps) {
  const count = pack.sessions.length;
  const dragging = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const geometry = useMemo(() => {
    const navs = pack.sessions.map((session) => session.nav);
    const ghosts = pack.sessions.map((_, index) => spyGhost(pack, index));
    const hwms = pack.sessions.map((session) => session.hwm);
    const values = [...navs, ...ghosts, ...hwms].filter((value): value is number => value !== null);
    const lo = values.length > 0 ? Math.min(...values) : 0;
    const hi = values.length > 0 ? Math.max(...values) : 1;
    const span = Math.max(1, hi - lo);
    const x = (index: number) => PAD_X + (count <= 1 ? 0 : (index / (count - 1)) * (width - 2 * PAD_X));
    const y = (value: number) => PAD_TOP + (1 - (value - lo) / span) * (height - PAD_TOP - PAD_BOTTOM);
    const path = (series: readonly (number | null)[]) => {
      let d = '';
      let pen = false;
      series.forEach((value, index) => {
        if (value === null) {
          pen = false;
          return;
        }
        d += (pen ? 'L' : 'M') + x(index).toFixed(1) + ' ' + y(value).toFixed(1);
        pen = true;
      });
      return d;
    };
    // HWM as a step: it only changes on stored sessions
    let hwmPath = '';
    hwms.forEach((value, index) => {
      if (value === null) return;
      const px = x(index).toFixed(1);
      const py = y(value).toFixed(1);
      hwmPath += hwmPath === '' ? 'M' + px + ' ' + py : 'H' + px + 'V' + py;
    });
    // depth: the drawdown between the stored HWM and NAV
    let depth = '';
    const pairs = pack.sessions.map((session, index) => ({ index, nav: session.nav, hwm: session.hwm }));
    const valid = pairs.filter((pair) => pair.nav !== null && pair.hwm !== null);
    if (valid.length > 1) {
      depth = 'M' + valid.map((pair) => x(pair.index).toFixed(1) + ' ' + y(pair.hwm ?? 0).toFixed(1)).join('L');
      depth += 'L' + [...valid].reverse().map((pair) => x(pair.index).toFixed(1) + ' ' + y(pair.nav ?? 0).toFixed(1)).join('L') + 'Z';
    }
    const months: { x: number; label: string }[] = [];
    let lastMonth = '';
    pack.sessions.forEach((session, index) => {
      const month = session.date.slice(0, 7);
      if (month !== lastMonth) {
        lastMonth = month;
        if (index > 0) months.push({ x: x(index), label: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(new Date(session.date + 'T12:00:00Z')) });
      }
    });
    return { x, y, nav: path(navs), ghost: path(ghosts), hwmPath, depth, months, navs, ghosts };
  }, [pack, count, width, height]);

  const index = Math.min(count - 1, Math.max(0, Math.floor(playhead + 1e-9)));
  const headX = geometry.x(playhead);
  const session = pack.sessions[index];
  const headNav = session?.nav ?? null;
  const peak = pack.peak;
  const peakSeen = full || (peak !== null && index >= peak.index);

  const scrubAt = useCallback(
    (clientX: number, done: boolean) => {
      const svg = svgRef.current;
      if (svg === null || count <= 1) return;
      const box = svg.getBoundingClientRect();
      const unit = (clientX - box.left - PAD_X) / Math.max(1, box.width - 2 * PAD_X);
      onScrub(Math.min(1, Math.max(0, unit)) * (count - 1), done);
    },
    [count, onScrub],
  );

  const clipId = 'tide-shore-past';
  const label = session === undefined ? 'no signal' : sessionDay(session.date) + ', NAV ' + (headNav === null ? 'no signal' : money(headNav));

  return (
    <svg
      ref={svgRef}
      className="tide-shore"
      width={width}
      height={height}
      viewBox={'0 0 ' + width + ' ' + height}
      role="slider"
      tabIndex={0}
      aria-label="Stored sessions"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, count - 1)}
      aria-valuenow={index}
      aria-valuetext={label}
      data-region="shore"
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        scrubAt(event.clientX, false);
      }}
      onPointerMove={(event) => {
        if (dragging.current) scrubAt(event.clientX, false);
      }}
      onPointerUp={(event) => {
        if (!dragging.current) return;
        dragging.current = false;
        scrubAt(event.clientX, true);
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') onStep(1);
        else if (event.key === 'ArrowLeft') onStep(-1);
        else if (event.key === 'Home') onScrub(0, true);
        else if (event.key === 'End') onScrub(count - 1, true);
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={full ? width : Math.max(0, headX)} height={height} />
        </clipPath>
        <linearGradient id="tide-depth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ember)" stopOpacity="0.02" />
          <stop offset="1" stopColor="var(--ember)" stopOpacity="0.16" />
        </linearGradient>
        <filter id="tide-glow" x="-10%" y="-50%" width="120%" height="200%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      {geometry.months.map((month) => (
        <g key={month.label} className="tide-shore-month">
          <line x1={month.x} x2={month.x} y1={PAD_TOP - 6} y2={height - PAD_BOTTOM + 2} />
          <text x={month.x + 4} y={height - 4}>{month.label}</text>
        </g>
      ))}

      {/* the future, faint: stored rows the playhead has not reached */}
      <path d={geometry.nav} className="tide-shore-future" />

      <g clipPath={'url(#' + clipId + ')'}>
        <path d={geometry.depth} fill="url(#tide-depth)" />
        <path d={geometry.hwmPath} className="tide-shore-hwm" />
        <path d={geometry.ghost} className="tide-shore-ghost" />
        <path d={geometry.nav} className="tide-shore-nav-glow" filter="url(#tide-glow)" />
        <path d={geometry.nav} className="tide-shore-nav" />
        {pack.sessions.flatMap((item) =>
          item.closes.map((close, order) => {
            const nav = item.nav;
            if (nav === null) return null;
            const cx = geometry.x(item.index);
            const reach = 4 + close.size / 5;
            const up = close.pnl >= 0;
            const base = geometry.y(nav) + (up ? -3 : 3) + (up ? -order * 2 : order * 2);
            return (
              <line
                key={close.id}
                x1={cx}
                x2={cx}
                y1={base}
                y2={base + (up ? -reach : reach)}
                className={up ? 'tide-shore-win' : 'tide-shore-loss'}
              />
            );
          }),
        )}
      </g>

      {peak === null ? null : (
        <g className="tide-shore-peak" data-seen={peakSeen ? 'true' : 'false'}>
          <path
            d={'M' + geometry.x(peak.index) + ' ' + (geometry.y(peak.nav) - 5) + 'l4 5l-4 5l-4 -5z'}
          />
          <text x={geometry.x(peak.index) + 8} y={geometry.y(peak.nav) - 6}>
            {money(peak.nav)} · {sessionDay(peak.date)}
          </text>
        </g>
      )}

      {full ? null : (
        <g className="tide-shore-head">
          <line x1={headX} x2={headX} y1={PAD_TOP - 8} y2={height - PAD_BOTTOM + 2} />
          {headNav === null ? null : <circle cx={geometry.x(index)} cy={geometry.y(headNav)} r={3} />}
        </g>
      )}
      {full && headNav !== null ? (
        <g className="tide-shore-head">
          <line x1={geometry.x(index)} x2={geometry.x(index)} y1={PAD_TOP - 8} y2={height - PAD_BOTTOM + 2} />
          <circle cx={geometry.x(index)} cy={geometry.y(headNav)} r={3} />
        </g>
      ) : null}
    </svg>
  );
}
