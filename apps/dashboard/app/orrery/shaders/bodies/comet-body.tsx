'use client';

/* eslint-disable react-hooks/immutability -- three.js uniforms are mutable GPU state. */

import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry, Points } from 'three';
import { useFrame } from '@react-three/fiber';

import { applyCometTailColor, createCometTailMaterial } from '../materials/comet';
import { applyStarLook, createStarMaterial } from '../materials/star';
import { useReducedMotion } from '../reduced-motion';
import { clampCount } from '../signals';
import { ORRERY_BUDGET } from '../tokens';
import { useTruthState } from '../truth';

export interface CometBodyProps {
  bodyColor: string;
  tailColor: string;
  rimColor: string;
  /** World-unit tail. The scene maps 24h volatility onto this. Null omits the tail. */
  tailLength: number | null;
  /** Lateral scatter of the tail, in world units. */
  spread: number;
  /** 0..1 shimmer. */
  flicker: number;
  emissive: number;
  headRadius: number;
  /** Point count along the tail, clamped to the comet budget. */
  segments: number;
  seed: number;
  reducedMotion: boolean;
}

/** Comet head plus one point-tail draw. A missing tail length draws the head only. */
export function CometBody(props: CometBodyProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const truth = useTruthState();
  const head = useMemo(() => createStarMaterial(), []);
  const tail = useMemo(() => createCometTailMaterial(), []);
  const segments = clampCount(props.segments, ORRERY_BUDGET.cometSegments);
  const geometry = useMemo(() => buildTail(segments, props.seed), [props.seed, segments]);
  const points = useMemo(() => {
    const mesh = new Points(geometry, tail.material);
    mesh.frustumCulled = false;
    return mesh;
  }, [geometry, tail.material]);

  useEffect(() => () => {
    head.material.dispose();
    tail.material.dispose();
    geometry.dispose();
  }, [geometry, head.material, tail.material]);

  useFrame(({ clock }) => {
    const truthAmount = truth.active ? truth.desaturation : 0;
    const time = reduced ? 0 : clock.elapsedTime;
    applyStarLook(head, props.bodyColor, props.rimColor, props.bodyColor, 1, false, props.emissive, truthAmount);
    head.inputs.pulse.value = reduced ? 0.4 : 0.55 + 0.45 * props.flicker;
    head.inputs.scroll.value = time * (1 + props.flicker);
    applyCometTailColor(tail, props.tailColor, props.emissive, truthAmount);
    tail.flicker.value = props.flicker;
    tail.time.value = time;
    tail.length.value = props.tailLength ?? 0;
    tail.spread.value = props.spread;
    tail.reduced.value = reduced ? 1 : 0;
  });

  const showTail = props.tailLength !== null && props.tailLength > 0 && segments > 0;

  return (
    <group>
      <mesh>
        <sphereGeometry args={[props.headRadius, 24, 18]} />
        <primitive object={head.material} attach="material" />
      </mesh>
      {showTail ? <primitive object={points} /> : null}
    </group>
  );
}

function buildTail(segments: number, seed: number): BufferGeometry {
  const geometry = new BufferGeometry();
  const along = new Float32Array(segments);
  const seeds = new Float32Array(segments);
  const position = new Float32Array(segments * 3);
  let state = seed >>> 0;
  for (let i = 0; i < segments; i += 1) {
    along[i] = segments <= 1 ? 0 : i / (segments - 1);
    state = (state + 0x6d2b79f5) >>> 0;
    seeds[i] = (state % 1000) / 1000;
    position[i * 3 + 2] = -along[i];
  }
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aAlong', new BufferAttribute(along, 1));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
  return geometry;
}
