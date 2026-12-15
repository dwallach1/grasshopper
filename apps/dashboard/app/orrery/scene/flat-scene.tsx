'use client';

import type { OrreryWorld } from '../../../lib/orrery';
import { discOffset } from '../../../lib/orrery';
import type { BooksStewardSlug } from '../../../lib/steward-books';

import { planetCaption } from '../../../lib/orrery';
import { PALETTE, hueColor } from './palette';

const CENTER = {
  quantanamo: { x: 28, y: 68 },
  oddsborne: { x: 72, y: 68 },
  bandit: { x: 50, y: 32 },
} as const satisfies Record<BooksStewardSlug, { x: number; y: number }>;

const SPAN = 16;

type FlatProps = {
  world: OrreryWorld;
  showGhosts: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
};

/** 2D sky used when WebGL2 is missing or the caller forces the flat renderer. */
export function FlatScene({ world, showGhosts, selectedId, onSelect }: FlatProps) {
  return (
    <div className="orrery-flat" data-orrery-flat="">
      <svg viewBox="0 0 100 100" role="img" aria-label="Orrery, flat fallback">
        <defs>
          <pattern id="orrery-hatch" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="2.2" stroke={PALETTE.dust} strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width="100" height="100" fill={PALETTE.void} />
        {world.memory.map((star) => (
          <circle
            key={star.id}
            cx={50 + star.point.x * 1.6}
            cy={18 + star.point.y * 0.35}
            r={star.brightness.state === 'stored' && star.brightness.value !== null ? 0.35 + star.brightness.value * 0.7 : 0.28}
            fill={star.brightness.state === 'stored' ? hueColor(star.hue) : 'url(#orrery-hatch)'}
            stroke={PALETTE.nosignal}
            strokeWidth="0.08"
          />
        ))}
        {world.systems.map((system) => {
          const center = CENTER[system.slug];
          return (
            <g key={system.slug}>
              <circle cx={center.x} cy={center.y} r={SPAN} fill="none" stroke={PALETTE.horizon} strokeWidth="0.25" />
              <circle cx={center.x} cy={center.y} r="1.3" fill={system.star} />
              <text x={center.x} y={center.y - SPAN - 1.4} textAnchor="middle" fill={PALETTE.dust} fontSize="2.1">
                {system.nav.state === 'stored' ? system.name : `${system.name} NO SIGNAL`}
              </text>
            </g>
          );
        })}
        {world.planets.map((planet) => {
          const center = CENTER[planet.steward];
          const disc = discOffset(planet.angle, planet.placementRadius);
          const missing = planet.kind === 'unmarked';
          return (
            <circle
              key={planet.id}
              cx={center.x + disc.x * SPAN}
              cy={center.y + disc.y * SPAN}
              r={1.1 + planet.scale * 0.7}
              fill={missing ? 'url(#orrery-hatch)' : planet.hue === 'down' ? PALETTE.void : hueColor(planet.hue)}
              stroke={missing ? PALETTE.dust : hueColor(planet.hue)}
              strokeWidth={planet.id === selectedId ? 0.45 : 0.2}
              onClick={() => onSelect(planet.id)}
            >
              <title>{planetCaption(planet)}</title>
            </circle>
          );
        })}
        {showGhosts && world.ghosts.feed === 'stored' ? world.ghosts.ghosts.map((ghost) => {
          const center = CENTER[ghost.steward];
          const radius = ghost.placement.state === 'stored' && ghost.placement.value !== null ? ghost.placement.value : 0.62;
          const disc = discOffset(ghost.angle, radius);
          return (
            <circle
              key={ghost.id}
              cx={center.x + disc.x * SPAN}
              cy={center.y + disc.y * SPAN}
              r="0.9"
              fill={ghost.verdict === 'unscored' ? 'url(#orrery-hatch)' : PALETTE.void}
              stroke={ghost.verdict === 'save' ? PALETTE.aurora : ghost.verdict === 'miss' ? PALETTE.horizon : PALETTE.dust}
              strokeWidth="0.25"
              onClick={() => onSelect(ghost.id)}
            />
          );
        }) : null}
      </svg>
    </div>
  );
}
