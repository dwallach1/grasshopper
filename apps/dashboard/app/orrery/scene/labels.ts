/** Which names are allowed on screen. At most 8 planets, and never more than 16 labels. */
import type { OrreryWorld } from '../../../lib/orrery';
import type { LadderLevel } from '../../../lib/orrery';
import type { BooksStewardSlug } from '../../../lib/steward-books';

export type SceneLabel = {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly priority: number;
};

export type LabelBox = {
  readonly id: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly width: number;
  readonly height: number;
  readonly priority: number;
};

export type PlacedLabel = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
};

const RINGS = [
  [0, -28],
  [40, -18],
  [-40, -18],
  [56, 4],
  [-56, 4],
  [0, -52],
  [28, -48],
  [-28, -48],
  [0, 18],
] as const;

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
  if (level === 'galaxy' && !selectedId) return labels;
  const pool = world.planets.filter((planet) => (focus && (deep || level === 'system') ? planet.steward === focus : true));
  const picked = selectedId ? pool.find((planet) => planet.id === selectedId) : undefined;
  const ranked = deep && picked
    ? [picked]
    : [...pool].sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.id.localeCompare(b.id)).slice(0, PLANET_CAP);
  for (const planet of ranked) {
    const important = planet.id === selectedId || planet.horizon === 'through' || planet.horizon === 'pulse' || planet.horizon === 'ember';
    labels.push({
      id: planet.id,
      text: planet.symbol,
      x: planet.world.x,
      y: planet.world.y + 0.16,
      z: planet.world.z,
      priority: planet.id === selectedId ? 3 : important ? 2 : 1,
    });
  }
  return labels.slice(0, LABEL_CAP);
}

/** Screen boxes for names. A box that cannot clear the others is hidden. */
export function placeLabelBoxes(
  boxes: readonly LabelBox[],
  reserved: readonly { x: number; y: number; w: number; h: number }[] = [],
): PlacedLabel[] {
  const ordered = [...boxes].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const taken: { x: number; y: number; w: number; h: number }[] = reserved.map((box) => ({ ...box }));
  const placed: PlacedLabel[] = [];
  for (const box of ordered) {
    const slot = findSlot(box, taken);
    if (!slot) {
      placed.push({ id: box.id, x: box.anchorX, y: box.anchorY, visible: false });
      continue;
    }
    taken.push({ x: slot.x, y: slot.y, w: box.width, h: box.height });
    placed.push({ id: box.id, x: slot.x, y: slot.y, visible: true });
  }
  return placed;
}

function findSlot(box: LabelBox, taken: readonly { x: number; y: number; w: number; h: number }[]) {
  for (let ring = 0; ring < 5; ring += 1) {
    const scale = 1 + ring * 0.7;
    for (const offset of RINGS) {
      const x = box.anchorX + offset[0] * scale - box.width / 2;
      const y = box.anchorY + offset[1] * scale - box.height / 2;
      if (!hits(x, y, box.width, box.height, taken)) return { x, y };
    }
  }
  return null;
}

function hits(
  x: number,
  y: number,
  width: number,
  height: number,
  taken: readonly { x: number; y: number; w: number; h: number }[],
): boolean {
  for (const box of taken) {
    const separated = x + width + 8 <= box.x || box.x + box.w + 8 <= x || y + height + 8 <= box.y || box.y + box.h + 8 <= y;
    if (!separated) return true;
  }
  return false;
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
