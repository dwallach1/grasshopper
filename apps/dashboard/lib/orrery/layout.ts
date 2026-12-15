/**
 * Where systems, planets, and memory stars sit.
 * Positions are a stable index of stored ids, not a physics solve.
 */
import { fieldAngle } from '../field-bodies';
import type { BooksStewardSlug } from '../steward-books';

import { stopPlacement } from './placement';

export type Vec3 = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

/** World radius of a stop ring. fieldPlacement radius 1 lands here. */
export const HORIZON_RADIUS = 2.15;

/** Closed trades sit on this shell, outside every stop ring. */
export const MEMORY_RADIUS = 13.5;

export const STEWARD_SLUGS = ['quantanamo', 'oddsborne', 'bandit'] as const;

export function systemOrigin(slug: BooksStewardSlug): Vec3 {
  if (slug === 'quantanamo') return { x: -5.4, y: 0, z: 0.2 };
  if (slug === 'oddsborne') return { x: 5.4, y: 0.12, z: -0.35 };
  return { x: 0.15, y: -0.08, z: 5.1 };
}

export function addVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

/** Local XZ orbit. Radius is the fieldPlacement radius, already 0..1-ish. */
export function orbitPoint(angle: number, placementRadius: number): Vec3 {
  const world = placementRadius * HORIZON_RADIUS;
  return { x: Math.sin(angle) * world, y: 0, z: Math.cos(angle) * world };
}

export function planetWorld(slug: BooksStewardSlug, angle: number, placementRadius: number): Vec3 {
  return addVec(systemOrigin(slug), orbitPoint(angle, placementRadius));
}

/** Fixed star on the memory shell. A second hash lifts it off the ecliptic. */
export function memoryPoint(id: string): Vec3 {
  const theta = fieldAngle(id);
  const lift = fieldAngle(`${id}:memory`);
  const y = (lift / (Math.PI * 2) - 0.5) * MEMORY_RADIUS * 0.72;
  const ring = Math.sqrt(Math.max(MEMORY_RADIUS * MEMORY_RADIUS - y * y, 1));
  return { x: Math.sin(theta) * ring, y, z: Math.cos(theta) * ring };
}

export function cameraPosition(target: Vec3, distance: number, azimuth: number, polar: number): Vec3 {
  const clamped = Math.min(Math.max(polar, 0.28), Math.PI / 2.05);
  const sinP = Math.sin(clamped);
  return {
    x: target.x + distance * sinP * Math.sin(azimuth),
    y: target.y + distance * Math.cos(clamped),
    z: target.z + distance * sinP * Math.cos(azimuth),
  };
}

export function lerpVec(from: Vec3, to: Vec3, t: number): Vec3 {
  const amount = Math.min(1, Math.max(0, t));
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
    z: from.z + (to.z - from.z) * amount,
  };
}

/** Disc offset shared by the 3D orbit and the flat fallback, in unit space. */
export function discOffset(angle: number, placementRadius: number) {
  return { x: Math.sin(angle) * placementRadius, y: Math.cos(angle) * placementRadius };
}

/** Confirms a world point uses the same radius the field would. */
export function placementWorldRadius(mark: number | null, line: number | null): number {
  return stopPlacement(mark, line).radius * HORIZON_RADIUS;
}
