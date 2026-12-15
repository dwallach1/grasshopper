'use client';

/* eslint-disable react-hooks/immutability -- three.js uniforms are mutable GPU state. */

import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry } from 'three';
import { useFrame } from '@react-three/fiber';

import { hexChannels } from '../color';
import { createMemoryMaterial } from '../materials/memory';
import { useTruthState } from '../truth';

export interface BackdropPointsProps {
  positions: readonly (readonly [number, number, number])[];
  /** Per-point brightness. Must be the same length as `positions`. */
  brightness: readonly number[];
  color: string;
  size: number;
  attenuation: number;
  emissive: number;
}

/**
 * Static points the horizon can bend. Brightness is per point so the caller
 * can pass a real field; this component does not invent a sky.
 * One draw. A length mismatch draws nothing.
 */
export function BackdropPoints(props: BackdropPointsProps) {
  const truth = useTruthState();
  const material = useMemo(
    () => createMemoryMaterial(props.size, props.attenuation),
    [props.attenuation, props.size],
  );
  const geometry = useMemo(
    () => buildBackdrop(props.positions, props.brightness, props.color, props.emissive),
    [props.brightness, props.color, props.emissive, props.positions],
  );

  useEffect(() => () => {
    material.dispose();
    geometry?.dispose();
  }, [geometry, material]);

  useFrame(() => {
    material.wireframe = false;
    material.opacity = truth.active ? 1 - truth.desaturation * 0.35 : 1;
  });

  if (!geometry) return null;

  return (
    <points geometry={geometry} material={material} frustumCulled={false} />
  );
}

function buildBackdrop(
  positions: readonly (readonly [number, number, number])[],
  brightness: readonly number[],
  color: string,
  emissive: number,
): BufferGeometry | null {
  if (positions.length === 0 || positions.length !== brightness.length) return null;
  const channels = hexChannels(color);
  if (channels === null) return null;
  const count = positions.length;
  const position = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const bright = new Float32Array(count);
  const hollow = new Float32Array(count);
  const missing = new Float32Array(count);
  const gain = Number.isFinite(emissive) ? emissive : 0;
  for (let i = 0; i < count; i += 1) {
    const point = positions[i];
    const lit = brightness[i];
    if (!point || lit === undefined) return null;
    position[i * 3] = point[0];
    position[i * 3 + 1] = point[1];
    position[i * 3 + 2] = point[2];
    colors[i * 3] = channels.r;
    colors[i * 3 + 1] = channels.g;
    colors[i * 3 + 2] = channels.b;
    bright[i] = (Number.isFinite(lit) ? lit : 0) * gain;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
  geometry.setAttribute('aBright', new BufferAttribute(bright, 1));
  geometry.setAttribute('aHollow', new BufferAttribute(hollow, 1));
  geometry.setAttribute('aMissing', new BufferAttribute(missing, 1));
  return geometry;
}
