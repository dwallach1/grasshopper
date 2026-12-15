/**
 * Island springs from the measured Dynamic Island fit (UX bible §6.4).
 * SwiftUI response/dampingFraction → Motion physics, mass 1:
 *   stiffness = (2π / response)²
 *   damping   = 4π · dampingFraction / response
 */

export type SwiftSpring = {
  response: number;
  dampingFraction: number;
};

export type PhysicsSpring = {
  mass: 1;
  stiffness: number;
  damping: number;
};

export const ISLAND_APPEAR: SwiftSpring = { response: 0.483, dampingFraction: 0.62 };
export const ISLAND_EXPAND: SwiftSpring = { response: 0.517, dampingFraction: 0.824 };
export const ISLAND_PRESS: SwiftSpring = { response: 0.387, dampingFraction: 0.792 };
export const ISLAND_COLLAPSE: SwiftSpring = { response: 0.479, dampingFraction: 0.894 };

/** Filament height and stored-value moves. Near critical, almost no overshoot. */
export const DATA_SPRING: SwiftSpring = { response: 0.55, dampingFraction: 0.9 };

export const ISLAND_SPRINGS = {
  appear: ISLAND_APPEAR,
  expand: ISLAND_EXPAND,
  press: ISLAND_PRESS,
  collapse: ISLAND_COLLAPSE,
} as const;

export type IslandSpringName = keyof typeof ISLAND_SPRINGS;

/** Keyboard actions, command bar, and context menus. */
export const KEYBOARD_MOTION_MS = 0;

export function physicsFromSwift(spring: SwiftSpring): PhysicsSpring {
  const stiffness = (2 * Math.PI / spring.response) ** 2;
  const damping = (4 * Math.PI * spring.dampingFraction) / spring.response;
  return { mass: 1, stiffness, damping };
}

export type SpringSample = {
  seconds: number;
  position: number;
};

const STEP_SECONDS = 1 / 240;
const SETTLE_POSITION = 0.001;
const SETTLE_VELOCITY = 0.001;
const MAX_SECONDS = 3;

/** Underdamped step response from 0 toward 1, starting at rest. */
export function simulateSpring(spring: SwiftSpring): readonly SpringSample[] {
  const physics = physicsFromSwift(spring);
  let position = 0;
  let velocity = 0;
  const samples: SpringSample[] = [{ seconds: 0, position: 0 }];
  for (let frame = 1; frame * STEP_SECONDS <= MAX_SECONDS; frame += 1) {
    const acceleration = -physics.stiffness * (position - 1) - physics.damping * velocity;
    velocity += acceleration * STEP_SECONDS;
    position += velocity * STEP_SECONDS;
    const seconds = frame * STEP_SECONDS;
    samples.push({ seconds, position });
    if (Math.abs(position - 1) < SETTLE_POSITION && Math.abs(velocity) < SETTLE_VELOCITY) break;
  }
  return samples;
}

export function settleSeconds(spring: SwiftSpring): number {
  const samples = simulateSpring(spring);
  return samples[samples.length - 1]?.seconds ?? 0;
}

/** Evenly spaced samples for CSS linear(). Includes the resting 1. */
export function springLinear(spring: SwiftSpring, steps = 18): string {
  const samples = simulateSpring(spring);
  const end = samples[samples.length - 1]?.seconds ?? 0;
  const points: number[] = [];
  for (let index = 0; index < steps; index += 1) {
    const at = end * (index / (steps - 1));
    points.push(positionAt(samples, at));
  }
  const body = points.map((point) => trim(point)).join(', ');
  return `linear(${body})`;
}

function positionAt(samples: readonly SpringSample[], seconds: number): number {
  const first = samples[0];
  if (!first || seconds <= first.seconds) return first?.position ?? 0;
  for (let index = 1; index < samples.length; index += 1) {
    const next = samples[index];
    const prev = samples[index - 1];
    if (!next || !prev) continue;
    if (seconds > next.seconds) continue;
    const span = next.seconds - prev.seconds;
    const t = span === 0 ? 0 : (seconds - prev.seconds) / span;
    return prev.position + (next.position - prev.position) * t;
  }
  return samples[samples.length - 1]?.position ?? 1;
}

function trim(value: number): string {
  const rounded = value.toFixed(4);
  return rounded.replace(/0+$/u, '').replace(/\.$/u, '');
}

export function islandEase(name: IslandSpringName): string {
  return springLinear(ISLAND_SPRINGS[name]);
}

export function islandDurationMs(name: IslandSpringName): number {
  return Math.round(settleSeconds(ISLAND_SPRINGS[name]) * 1000);
}
