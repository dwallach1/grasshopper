/** Which names are allowed on screen. At most 8 planets, and never more than 16 labels. */
import type { OrreryWorld } from '../../../lib/orrery';
import type { LadderLevel } from '../../../lib/orrery';
import type { BooksStewardSlug } from '../../../lib/steward-books';

import { planetCaption, systemCaption } from '../../../lib/orrery';

export type SceneLabel = {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

const PLANET_CAP = 8;
const LABEL_CAP = 16;

export function sceneLabels(
  world: OrreryWorld,
  level: LadderLevel,
  focus: BooksStewardSlug | null,
  selectedId: string | null,
): SceneLabel[] {
  const labels: SceneLabel[] = [];
  const deep = level === 'planet' || level === 'day' || level === 'fill' || level === 'row';
  const systems = deep && focus
    ? world.systems.filter((system) => system.slug === focus)
    : level === 'system' && focus
      ? world.systems.filter((system) => system.slug === focus)
      : world.systems;
  for (const system of systems) {
    labels.push({
      id: `system:${system.slug}`,
      text: systemCaption(system),
      x: system.origin.x,
      y: system.origin.y + 0.42,
      z: system.origin.z,
    });
  }
  const pool = world.planets.filter((planet) => (focus && (deep || level === 'system') ? planet.steward === focus : true));
  const picked = selectedId ? pool.find((planet) => planet.id === selectedId) : undefined;
  const ranked = deep && picked
    ? [picked]
    : [...pool].sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.id.localeCompare(b.id)).slice(0, PLANET_CAP);
  for (const planet of ranked) {
    labels.push({
      id: planet.id,
      text: planetCaption(planet),
      x: planet.world.x,
      y: planet.world.y + 0.16,
      z: planet.world.z,
    });
  }
  return labels.slice(0, LABEL_CAP);
}

export function focusSteward(
  world: OrreryWorld,
  level: LadderLevel,
  selectedId: string | null,
): BooksStewardSlug | null {
  const selected = world.planets.find((planet) => planet.id === selectedId);
  if (selected) return selected.steward;
  if (level === 'galaxy') return null;
  const ranked = [...world.systems].sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''));
  return ranked.find((system) => world.planets.some((planet) => planet.steward === system.slug))?.slug ?? null;
}
