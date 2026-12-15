import { useMemo } from 'react';
import type { Temperature, WaterlineLayout, WaterlineSlot } from '../../../lib/waterline/layout';

/**
 * The Waterline drawn as one SVG: the first paint before the shader compiles,
 * and the whole instrument under reduced motion or without WebGL2. Same
 * layout() numbers as the shader, the same encodings as the 2D path, no motion.
 * x is a percentage of the box so the server render holds before measurement.
 */

const COLORS = {
  lumen: 'oklch(0.92 0.045 250)',
  neutral: 'oklch(0.95 0.035 80)',
  ember: 'oklch(0.8 0.14 62)',
  'ember-hot': 'oklch(0.76 0.16 55)',
  signal: 'oklch(0.66 0.21 27)',
  none: 'transparent',
} satisfies Record<Temperature, string>;
const GOLD = 'oklch(0.84 0.12 85)';
const HAIR = 'oklch(0.78 0.02 250)';

function pct(slot: WaterlineSlot, width: number): string {
  return ((slot.x / Math.max(width, 1)) * 100).toFixed(3) + '%';
}

function Strand({ slot, model, id }: { readonly slot: WaterlineSlot; readonly model: WaterlineLayout; readonly id: string }) {
  if (slot.temperature === 'none') {
    // no signal: a short hatched stub at the line, never a height
    return (
      <svg x={pct(slot, model.width)} y={0} overflow="visible">
        <rect x={-5} y={model.lineY - 40} width={10} height={40} fill={'url(#' + id + '-hatch)'} opacity={0.7} />
      </svg>
    );
  }
  const color = COLORS[slot.temperature];
  const tipY = model.lineY - slot.tip;
  const up = slot.tip >= 0;
  const top = Math.min(tipY, model.lineY);
  const height = Math.max(1, Math.abs(slot.tip));
  const reflect = up ? Math.min(slot.tip, model.depth) * 0.6 : 0;
  const halfPitch = model.pitch * 0.3;
  const locked = slot.lockedProfit && slot.cost !== null && slot.cost < 0;
  return (
    <svg x={pct(slot, model.width)} y={0} overflow="visible" data-strand={slot.symbol}>
      {reflect > 0 ? (
        <rect x={-slot.core / 2} y={model.lineY} width={slot.core} height={reflect} fill={'url(#' + id + '-reflect)'} />
      ) : null}
      <rect
        x={-slot.core / 2}
        y={top}
        width={slot.core}
        height={height}
        rx={slot.core / 2}
        fill={up ? 'url(#' + id + '-rise-' + slot.temperature + ')' : 'url(#' + id + '-sink)'}
      />
      {slot.prev === null ? null : (
        <circle cx={0} cy={model.lineY - slot.prev} r={1.8} fill="none" stroke={HAIR} strokeOpacity={0.32} strokeWidth={0.75} />
      )}
      {slot.cost === null ? null : (
        <>
          {slot.cost > slot.tip ? (
            <line x1={0} x2={0} y1={tipY} y2={model.lineY - slot.cost} stroke={HAIR} strokeOpacity={0.14} strokeWidth={0.75} strokeDasharray="1.5 1.5" />
          ) : null}
          <rect x={-3} y={model.lineY - slot.cost - 0.5} width={6} height={1} fill={locked ? GOLD : HAIR} opacity={locked ? 1 : 0.6} />
          {locked ? <rect x={-0.4} y={model.lineY} width={0.8} height={-(slot.cost ?? 0)} fill={GOLD} opacity={0.4} /> : null}
        </>
      )}
      <circle cx={0} cy={tipY} r={9} fill={'url(#' + id + '-halo-' + slot.temperature + ')'} />
      <circle cx={0} cy={tipY} r={1.6} fill={color} />
      {slot.gateDays === null ? null : (
        <path d={'M0 ' + (tipY - 15) + 'l3 3-3 3-3-3z'} fill={slot.earningsSeat ? GOLD : HAIR} opacity={slot.earningsSeat ? 1 : 0.8} />
      )}
      {slot.stage === 'trail' ? <rect x={-halfPitch} y={model.lineY - 0.5} width={halfPitch * 2} height={1} fill={GOLD} /> : null}
      {slot.stage === 'half_sold' ? (
        <>
          <rect x={-halfPitch} y={model.lineY - 0.5} width={halfPitch - 2} height={1} fill={GOLD} />
          <rect x={2} y={model.lineY - 0.5} width={halfPitch - 2} height={1} fill={GOLD} />
        </>
      ) : null}
      {slot.stage === 'cost' ? <rect x={-halfPitch} y={model.lineY + 2} width={halfPitch * 2} height={1} fill={HAIR} opacity={0.45} /> : null}
    </svg>
  );
}

const TEMPS: readonly Temperature[] = ['lumen', 'neutral', 'ember', 'ember-hot', 'signal'];

/**
 * Layout uses Math.log1p, whose last bits differ between the server's engine and
 * the browser's; rounding every drawn number to 1/100 px makes the server SVG and
 * the hydrated SVG identical (only + − × ÷ follow, which are exact everywhere).
 */
function px(value: number): number {
  return Math.round(value * 100) / 100;
}

function pxOrNull(value: number | null): number | null {
  return value === null ? null : px(value);
}

function rounded(model: WaterlineLayout): WaterlineLayout {
  return {
    ...model,
    width: px(model.width),
    height: px(model.height),
    sceneHeight: px(model.sceneHeight),
    lineY: px(model.lineY),
    air: px(model.air),
    depth: px(model.depth),
    pitch: px(model.pitch),
    slots: model.slots.map((slot) => ({ ...slot, x: px(slot.x), tip: px(slot.tip), prev: pxOrNull(slot.prev), cost: pxOrNull(slot.cost), core: px(slot.core) })),
  };
}

export function WaterlineSvg({ model: raw, id = 'wl' }: { readonly model: WaterlineLayout; readonly id?: string }) {
  const model = useMemo(() => rounded(raw), [raw]);
  const { sceneHeight, lineY } = model;
  return (
    <svg className="wl-svg" width="100%" height={sceneHeight} aria-hidden="true" focusable="false" data-waterline-svg="">
      <defs>
        <linearGradient id={id + '-sky'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="oklch(0.105 0.01 255)" />
          <stop offset="1" stopColor="oklch(0.15 0.014 255)" />
        </linearGradient>
        <linearGradient id={id + '-sea'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="oklch(0.14 0.014 255)" />
          <stop offset="1" stopColor="oklch(0.09 0.008 255)" />
        </linearGradient>
        <linearGradient id={id + '-horizon'} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={HAIR} stopOpacity="0" />
          <stop offset="0.12" stopColor={HAIR} stopOpacity="0.55" />
          <stop offset="0.88" stopColor={HAIR} stopOpacity="0.55" />
          <stop offset="1" stopColor={HAIR} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + '-haze'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={HAIR} stopOpacity="0" />
          <stop offset="0.5" stopColor={HAIR} stopOpacity="0.07" />
          <stop offset="1" stopColor={HAIR} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + '-reflect'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={HAIR} stopOpacity="0.2" />
          <stop offset="1" stopColor={HAIR} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + '-sink'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={COLORS.signal} stopOpacity="0.25" />
          <stop offset="1" stopColor={COLORS.signal} />
        </linearGradient>
        {TEMPS.map((temp) => (
          <linearGradient key={'rise-' + temp} id={id + '-rise-' + temp} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={HAIR} stopOpacity="0.1" />
            <stop offset="1" stopColor={COLORS[temp]} />
          </linearGradient>
        ))}
        {TEMPS.map((temp) => (
          <radialGradient key={'halo-' + temp} id={id + '-halo-' + temp}>
            <stop offset="0" stopColor={COLORS[temp]} stopOpacity="0.9" />
            <stop offset="0.3" stopColor={COLORS[temp]} stopOpacity="0.28" />
            <stop offset="1" stopColor={COLORS[temp]} stopOpacity="0" />
          </radialGradient>
        ))}
        <pattern id={id + '-hatch'} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1" height="4" fill={HAIR} opacity="0.45" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="100%" height={lineY} fill={'url(#' + id + '-sky)'} />
      <rect x="0" y={lineY} width="100%" height={Math.max(0, sceneHeight - lineY)} fill={'url(#' + id + '-sea)'} />
      <rect x="0" y={lineY - 6} width="100%" height="12" fill={'url(#' + id + '-haze)'} />
      {model.slots.map((slot) => (
        <Strand key={slot.symbol} slot={slot} model={model} id={id} />
      ))}
      <rect x="0" y={lineY - 0.5} width="100%" height="1" fill={'url(#' + id + '-horizon)'} />
    </svg>
  );
}
