/** Word-size sparkline. Fewer than two stored closes is a hatch, not a flat line. */

import type { ClosePoint } from './model';
import { escapeHtml } from './text';

export function sparkline(points: readonly ClosePoint[], line: number | null, key: string): string {
  if (points.length < 2) {
    return `<svg class="spark missing" viewBox="0 0 72 28" width="72" height="28" role="img" aria-label="no signal">
      <rect width="72" height="28" fill="url(#spark-hatch-${escapeHtml(key)})"/>
      <defs>
        <pattern id="spark-hatch-${escapeHtml(key)}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
          <rect width="6" height="6" fill="transparent"/>
          <rect width="1" height="6" fill="oklch(1 0 0 / 0.16)"/>
        </pattern>
      </defs>
    </svg>`;
  }
  const closes = points.map((point) => point.close);
  const levels = line === null ? closes : [...closes, line];
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  const span = high - low || 1;
  const step = 70 / (points.length - 1);
  const coords = points.map((point, index) => {
    const x = 1 + index * step;
    const y = 24 - ((point.close - low) / span) * 20;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const floor = line === null ? '' : `<line x1="0" y1="${(24 - ((line - low) / span) * 20).toFixed(2)}" x2="72" y2="${(24 - ((line - low) / span) * 20).toFixed(2)}" stroke="oklch(0.84 0.08 85)" stroke-opacity="0.7" stroke-width="1"/>`;
  return `<svg class="spark" viewBox="0 0 72 28" width="72" height="28" role="img" aria-label="close path">
    ${floor}
    <polyline points="${coords.join(' ')}" fill="none" stroke="oklch(0.92 0.04 220)" stroke-width="1.25"/>
  </svg>`;
}
