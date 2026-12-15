/**
 * SVG waterline for the review plate. This is the no-WebGL picture:
 * filaments of light, one horizon, a reflection. No scene graph.
 * TODO(WS2): the product canvas replaces this drawing. The layout numbers
 * stay in `layout.ts`.
 */

import type { PlacedStrand, WaterlineLayout } from './layout';
import type { TipTemp } from './traced';
import { escapeHtml } from './text';

function colorFor(temp: TipTemp): string {
  if (temp === 'lumen') return 'oklch(0.92 0.06 205)';
  if (temp === 'neutral') return 'oklch(0.88 0.02 90)';
  if (temp === 'ember' || temp === 'breath') return 'oklch(0.80 0.14 62)';
  if (temp === 'signal') return 'oklch(0.66 0.21 27)';
  return 'oklch(0.62 0.01 255)';
}

function glowFor(temp: TipTemp): string {
  if (temp === 'lumen') return 'oklch(0.85 0.12 205)';
  if (temp === 'neutral') return 'oklch(0.84 0.04 90)';
  if (temp === 'signal') return 'oklch(0.66 0.21 27)';
  if (temp === 'missing') return 'oklch(0.7 0.01 255)';
  return 'oklch(0.72 0.16 55)';
}

function px(value: number): string {
  return value.toFixed(2);
}

function filament(strand: PlacedStrand, lineY: number): string {
  const color = colorFor(strand.temp);
  const glow = glowFor(strand.temp);
  const breath = strand.temp === 'breath' ? ' breath' : '';
  if (strand.missing) {
    const top = lineY - 64;
    return `<g class="missing-strand" data-symbol="${escapeHtml(strand.symbol)}">
      <rect x="${px(strand.x - 6)}" y="${px(top)}" width="12" height="64" fill="url(#hatch)" />
    </g>`;
  }
  const top = Math.min(strand.tipY, lineY);
  const bottom = Math.max(strand.tipY, lineY);
  const height = Math.max(1, bottom - top);
  const core = strand.widthPx;
  const wake =
    strand.prevY === null
      ? ''
      : `<line x1="${px(strand.x)}" y1="${px(strand.prevY)}" x2="${px(strand.x)}" y2="${px(strand.tipY)}" stroke="${color}" stroke-width="${px(core)}" stroke-opacity="0.3" stroke-linecap="round"/>`;
  const gold =
    strand.costY !== null && strand.costY > lineY
      ? `<rect x="${px(strand.x - core)}" y="${px(lineY)}" width="${px(core * 2)}" height="${px(Math.min(48, strand.costY - lineY))}" fill="oklch(0.84 0.12 85)" opacity="0.16"/>`
      : '';
  const onSegment =
    strand.costY !== null &&
    ((strand.tipY <= lineY && strand.costY >= strand.tipY && strand.costY <= lineY) ||
      (strand.tipY > lineY && strand.costY <= strand.tipY && strand.costY >= lineY));
  const cost = onSegment
    ? `<line x1="${px(strand.x - 6)}" y1="${px(strand.costY ?? 0)}" x2="${px(strand.x + 6)}" y2="${px(strand.costY ?? 0)}" stroke="${(strand.costY ?? 0) > lineY ? 'oklch(0.84 0.12 85)' : 'oklch(0.96 0.005 255)'}" stroke-opacity="0.7" stroke-width="1"/>`
    : '';
  const gate =
    strand.gateDays === null
      ? ''
      : `<g class="gate">
          <rect x="${px(strand.x - 2.2)}" y="${px(strand.tipY - 22)}" width="4.4" height="4.4" transform="rotate(45 ${px(strand.x)} ${px(strand.tipY - 19.8)})" fill="${strand.gateSeat === true ? 'oklch(0.84 0.12 85)' : 'oklch(0.92 0.06 205)'}" />
        </g>`;
  const cap = strand.capped
    ? `<path d="M${px(strand.x - 4)} ${px(strand.tipY + 6)} L${px(strand.x)} ${px(strand.tipY)} L${px(strand.x + 4)} ${px(strand.tipY + 6)}" fill="none" stroke="${color}" stroke-width="1"/>`
    : '';
  const stage =
    strand.stage === 'trail'
      ? `<rect x="${px(strand.x - 14)}" y="${px(lineY - 1)}" width="28" height="2" fill="oklch(0.84 0.12 85)" opacity="0.9"/>`
      : strand.stage === 'at_cost'
        ? `<rect x="${px(strand.x - 12)}" y="${px(lineY - 3)}" width="24" height="1" fill="oklch(0.96 0.005 255)" opacity="0.7"/>`
        : strand.stage === 'half_sold'
          ? `<rect x="${px(strand.x - 14)}" y="${px(lineY - 1)}" width="10" height="2" fill="oklch(0.84 0.12 85)"/><rect x="${px(strand.x + 4)}" y="${px(lineY - 1)}" width="10" height="2" fill="oklch(0.84 0.12 85)"/>`
          : '';
  const stain =
    strand.temp === 'breath'
      ? `<ellipse cx="${px(strand.x)}" cy="${px(lineY)}" rx="28" ry="6" fill="${glow}" opacity="0.35"/>`
      : '';
  return `<g class="strand${breath}" data-symbol="${escapeHtml(strand.symbol)}">
    ${stain}${gold}${wake}
    <rect x="${px(strand.x - core * 3.2)}" y="${px(top)}" width="${px(core * 6.4)}" height="${px(height)}" fill="${glow}" opacity="0.13"/>
    <rect x="${px(strand.x - core * 1.4)}" y="${px(top)}" width="${px(core * 2.8)}" height="${px(height)}" fill="${glow}" opacity="0.28"/>
    <rect x="${px(strand.x - core / 2)}" y="${px(top)}" width="${px(core)}" height="${px(height)}" fill="${color}"/>
    <circle cx="${px(strand.x)}" cy="${px(strand.tipY)}" r="${px(Math.max(2.2, core))}" fill="${color}"/>
    <circle cx="${px(strand.x)}" cy="${px(strand.tipY)}" r="${px(core * 3.4)}" fill="${glow}" opacity="0.35"/>
    ${cost}${gate}${cap}${stage}
  </g>`;
}

function reflection(strand: PlacedStrand, lineY: number, floor: number): string {
  if (strand.missing || strand.under) return '';
  const rise = Math.max(8, lineY - strand.tipY);
  const depth = Math.min(floor - lineY - 4, rise * 0.72);
  if (!(depth > 4)) return '';
  const color = colorFor(strand.temp);
  const sway = Math.sin(strand.slot * 1.7) * 1.2;
  const core = strand.widthPx;
  return `<path d="M${px(strand.x)} ${px(lineY)} Q${px(strand.x + sway)} ${px(lineY + depth * 0.55)} ${px(strand.x - sway * 0.35)} ${px(lineY + depth)}" fill="none" stroke="${color}" stroke-width="${px(Math.max(core, 1.6))}" stroke-linecap="round" opacity="0.28"/>`;
}

export function waterlineSvg(layout: WaterlineLayout, summary: string): string {
  const { width, height, lineY } = layout.box;
  const labelTop = layout.box.labelTop;
  const filaments = layout.strands.map((strand) => filament(strand, lineY)).join('');
  const mirrors = layout.strands.map((strand) => reflection(strand, lineY, labelTop)).join('');
  return `<svg class="sea-svg" viewBox="0 0 ${px(width)} ${px(height)}" width="${px(width)}" height="${px(height)}" role="img" aria-label="${escapeHtml(summary)}">
    <defs>
      <linearGradient id="air" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="oklch(0.115 0.012 255)"/>
        <stop offset="0.72" stop-color="oklch(0.145 0.016 250)"/>
        <stop offset="1" stop-color="oklch(0.20 0.03 230)"/>
      </linearGradient>
      <linearGradient id="deep" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="oklch(0.13 0.02 250)"/>
        <stop offset="1" stop-color="oklch(0.09 0.015 255)"/>
      </linearGradient>
      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="white" stop-opacity="0.55"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </linearGradient>
      <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
        <rect width="6" height="6" fill="oklch(0.16 0.01 255)"/>
        <rect width="1" height="6" fill="oklch(1 0 0 / 0.18)"/>
      </pattern>
      <filter id="grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4"/>
        <feColorMatrix type="saturate" values="0"/>
        <feComponentTransfer><feFuncA type="linear" slope="0.045"/></feComponentTransfer>
      </filter>
      <mask id="mirror"><rect x="0" y="${px(lineY)}" width="${px(width)}" height="${px(labelTop - lineY)}" fill="url(#fade)"/></mask>
    </defs>
    <rect x="0" y="0" width="${px(width)}" height="${px(lineY)}" fill="url(#air)"/>
    <rect x="0" y="${px(lineY)}" width="${px(width)}" height="${px(height - lineY)}" fill="url(#deep)"/>
    <rect x="0" y="0" width="${px(width)}" height="${px(height)}" filter="url(#grain)" opacity="0.22"/>
    <g class="reflection" mask="url(#mirror)">${mirrors}</g>
    ${filaments}
    <rect x="0" y="${px(lineY - 3)}" width="${px(width)}" height="6" fill="oklch(0.85 0.04 220)" opacity="0.18"/>
    <rect x="0" y="${px(lineY)}" width="${px(width)}" height="1" fill="oklch(0.94 0.02 220)" opacity="0.85"/>
  </svg>`;
}
