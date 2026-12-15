'use client';

/* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect -- three.js uniforms are mutable GPU state. */

import { useEffect, useRef, useState } from 'react';
import { BufferAttribute, BufferGeometry, Points } from 'three';
import { useFrame, useThree } from '@react-three/fiber';

import { NEBULA_SIM_FRAGMENT } from '../glsl';
import { applyPointColor, createPointFieldMaterial, type PointFieldHandles } from '../materials/points';
import { createPingPong, floatField, simUvAttribute, writeVec3, type PingPong } from '../ping-pong';
import { useReducedMotion } from '../reduced-motion';
import { fitParticleGrid, mulberry32, particleCeiling } from '../signals';
import { ORRERY_BUDGET } from '../tokens';

export interface NebulaDustProps {
  particleCount: number;
  color: string;
  emissive: number;
  pointSize: number;
  attenuation: number;
  /** Curl speed in world units per second. */
  speed: number;
  /** Spatial frequency of the curl. */
  frequency: number;
  /** Sphere the field stays inside. */
  radius: number;
  seed: number;
  reducedMotion: boolean;
}

interface NebulaSim {
  points: Points;
  ping: PingPong;
  handles: PointFieldHandles;
}

/**
 * Curl-noise field for the nebula and the pre-gather First Light dust.
 * WebGL2 uses an FBO ping-pong (one sim draw, one point draw).
 * Reduced motion renders nothing. The WebGPU path is `WebGpuDustMount`.
 */
export function NebulaDust(props: NebulaDustProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const gl = useThree((state) => state.gl);
  const [sim, setSim] = useState<NebulaSim | null>(null);
  const clock = useRef(0);

  useEffect(() => {
    if (reduced) {
      setSim(null);
      return;
    }
    let cancelled = false;
    const cap = particleCeiling('webgl2', Math.min(props.particleCount, ORRERY_BUDGET.nebulaWebgl2));
    const grid = fitParticleGrid(props.particleCount, cap, ORRERY_BUDGET.textureEdge);
    if (grid.count === 0) {
      setSim(null);
      return;
    }
    const random = mulberry32(props.seed);
    const origin = floatField(grid.width, grid.height, (data) => {
      for (let i = 0; i < grid.count; i += 1) {
        const z = random() * 2 - 1;
        const t = random() * Math.PI * 2;
        const r = Math.sqrt(Math.max(0, 1 - z * z)) * props.radius * Math.cbrt(random());
        writeVec3(data, i, Math.cos(t) * r, Math.sin(t) * r, z * props.radius * Math.cbrt(random()));
      }
    });
    const ping = createPingPong(grid.width, grid.height, NEBULA_SIM_FRAGMENT, {
      positionMap: { value: origin },
      uTime: { value: 0 },
      uDt: { value: 0 },
      uSpeed: { value: props.speed },
      uFrequency: { value: props.frequency },
      uRadius: { value: props.radius },
    });
    ping.seed(gl, origin);
    const handles = createPointFieldMaterial(ping.texture(), true);
    applyPointColor(handles, props.color, props.emissive, props.pointSize);
    const geometry = new BufferGeometry();
    geometry.setAttribute('simUv', new BufferAttribute(simUvAttribute(grid.width, grid.height), 2));
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(grid.count * 3), 3));
    const points = new Points(geometry, handles.material);
    points.frustumCulled = false;
    if (!cancelled) setSim({ points, ping, handles });
    return () => {
      cancelled = true;
      ping.dispose();
      origin.dispose();
      handles.material.dispose();
      geometry.dispose();
    };
  }, [
    gl,
    props.color,
    props.emissive,
    props.frequency,
    props.particleCount,
    props.pointSize,
    props.radius,
    props.seed,
    props.speed,
    reduced,
  ]);

  useFrame(({ clock: frameClock }) => {
    if (!sim || reduced) return;
    const time = frameClock.elapsedTime;
    const dt = clock.current === 0 ? 0 : Math.min(0.05, Math.max(0, time - clock.current));
    clock.current = time;
    const uniforms = sim.ping.material.uniforms;
    const uTime = uniforms.uTime;
    const uDt = uniforms.uDt;
    const uSpeed = uniforms.uSpeed;
    const uFrequency = uniforms.uFrequency;
    const uRadius = uniforms.uRadius;
    if (uTime) uTime.value = time;
    if (uDt) uDt.value = dt;
    if (uSpeed) uSpeed.value = props.speed;
    if (uFrequency) uFrequency.value = props.frequency;
    if (uRadius) uRadius.value = props.radius;
    sim.ping.step(gl);
    sim.handles.positionMap.value = sim.ping.texture();
    sim.points.visible = applyPointColor(sim.handles, props.color, props.emissive, props.pointSize);
    sim.handles.attenuation.value = props.attenuation;
  });

  if (!sim) return null;
  return <primitive object={sim.points} />;
}
