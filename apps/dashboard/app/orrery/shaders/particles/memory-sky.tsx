'use client';

import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry } from 'three';

import { hexChannels } from '../color';
import { createMemoryMaterial } from '../materials/memory';
import { memoryBrightness, outcomeFill, type BookOutcome } from '../signals';

export interface MemoryStarDatum {
  id: string;
  position: readonly [number, number, number];
  /** Realized return as a fraction. 0.18 is +18%. Null means it was not stored. */
  realizedReturn: number | null;
  /** Null means the sign was not stored. The point is then NO SIGNAL, not a guessed color. */
  outcome: BookOutcome | null;
}

export interface MemorySkyProps {
  stars: readonly MemoryStarDatum[];
  /** Brightness at a zero return. */
  floor: number;
  /** Brightness added per unit of |realized return|. */
  perUnit: number;
  /** Cap. Values above 1 bloom when the post stack is mounted. */
  cap: number;
  gainColor: string;
  lossColor: string;
  flatColor: string;
  missingColor: string;
  size: number;
  attenuation: number;
}

/**
 * Closed trades as fixed stars. Brightness is |realized return|.
 * A missing return or sign is a hatched point, never a dim win.
 * One draw.
 */
export function MemorySky(props: MemorySkyProps) {
  const material = useMemo(
    () => createMemoryMaterial(props.size, props.attenuation),
    [props.attenuation, props.size],
  );
  const geometry = useMemo(
    () =>
      buildMemory(
        props.stars,
        props.floor,
        props.perUnit,
        props.cap,
        props.gainColor,
        props.lossColor,
        props.flatColor,
        props.missingColor,
      ),
    [
      props.cap,
      props.flatColor,
      props.floor,
      props.gainColor,
      props.lossColor,
      props.missingColor,
      props.perUnit,
      props.stars,
    ],
  );

  useEffect(() => () => {
    material.dispose();
    geometry?.dispose();
  }, [geometry, material]);

  if (!geometry) return null;
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

function buildMemory(
  stars: readonly MemoryStarDatum[],
  floor: number,
  perUnit: number,
  cap: number,
  gainColor: string,
  lossColor: string,
  flatColor: string,
  missingColor: string,
): BufferGeometry | null {
  if (stars.length === 0) return null;
  const gain = hexChannels(gainColor);
  const loss = hexChannels(lossColor);
  const flat = hexChannels(flatColor);
  const missing = hexChannels(missingColor);
  if (!gain || !loss || !flat || !missing) return null;
  const count = stars.length;
  const position = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const bright = new Float32Array(count);
  const hollow = new Float32Array(count);
  const missingFlag = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const star = stars[i];
    if (!star) return null;
    position[i * 3] = star.position[0];
    position[i * 3 + 1] = star.position[1];
    position[i * 3 + 2] = star.position[2];
    const unknown = star.realizedReturn === null || star.outcome === null;
    const channels = unknown
      ? missing
      : star.outcome === 'loss'
        ? loss
        : star.outcome === 'gain'
          ? gain
          : flat;
    colors[i * 3] = channels.r;
    colors[i * 3 + 1] = channels.g;
    colors[i * 3 + 2] = channels.b;
    bright[i] = unknown || star.realizedReturn === null
      ? 1
      : memoryBrightness(star.realizedReturn, floor, perUnit, cap);
    hollow[i] = !unknown && star.outcome !== null && outcomeFill(star.outcome) === 'hollow' ? 1 : 0;
    missingFlag[i] = unknown ? 1 : 0;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
  geometry.setAttribute('aBright', new BufferAttribute(bright, 1));
  geometry.setAttribute('aHollow', new BufferAttribute(hollow, 1));
  geometry.setAttribute('aMissing', new BufferAttribute(missingFlag, 1));
  return geometry;
}
