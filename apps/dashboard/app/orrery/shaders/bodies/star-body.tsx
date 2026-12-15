'use client';

/* eslint-disable react-hooks/refs -- three.js uniforms are mutable GPU state. */

import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';

import { applyStarLook, createAtmosphereMaterial, createStarMaterial } from '../materials/star';
import { useReducedMotion } from '../reduced-motion';
import { breathePeriod, breatheSample, type MoveDirection, type StarFill } from '../signals';
import { ORRERY_MOTION } from '../tokens';
import { useTruthState } from '../truth';

export interface StarBodyProps {
  coreColor: string;
  rimColor: string;
  /** Gain, loss, or identity tint mixed in by `saturation`. */
  tintColor: string;
  /** 0..1. The scene maps |unrealized P/L| into this. */
  saturation: number;
  fill: StarFill;
  direction: MoveDirection;
  /** Fraction. Null means today's change is not stored, so the band does not pulse. */
  dayChange: number | null;
  /** Extra breathe cycles per unit of |day change|. */
  changeScale: number;
  restPeriodSeconds: number;
  /** Values above 1 bloom once the post stack is mounted. */
  emissive: number;
  radius: number;
  reducedMotion: boolean;
}

/**
 * One steward or lot body. Draw calls: the sphere, plus a direction marker when
 * the move is up or down. Combined atmosphere lives in the same shader.
 */
export function StarBody(props: StarBodyProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const truth = useTruthState();
  const star = useRef<ReturnType<typeof createStarMaterial> | null>(null);
  const markerRef = useRef<ReturnType<typeof createStarMaterial> | null>(null);
  if (star.current === null) star.current = createStarMaterial();
  if (markerRef.current === null) markerRef.current = createStarMaterial();
  const handles = star.current;
  const marker = markerRef.current;

  useEffect(() => () => {
    star.current?.material.dispose();
    markerRef.current?.material.dispose();
  }, []);

  useFrame(({ clock }) => {
    const period = reduced
      ? null
      : breathePeriod(props.dayChange, props.restPeriodSeconds, props.changeScale);
    const pulse = breatheSample(clock.elapsedTime, period);
    const scroll = period === null ? 0 : clock.elapsedTime * (ORRERY_MOTION.breathePeriodSeconds / period);
    const truthAmount = truth.active ? truth.desaturation : 0;
    const hollow = props.fill === 'hollow';
    const live = star.current;
    const liveMarker = markerRef.current;
    if (live === null || liveMarker === null) return;
    applyStarLook(
      live,
      props.coreColor,
      props.rimColor,
      props.tintColor,
      props.saturation,
      hollow,
      props.emissive,
      truthAmount,
    );
    applyStarLook(liveMarker, props.tintColor, props.tintColor, props.tintColor, 1, false, props.emissive, truthAmount);
    live.inputs.pulse.value = 0.35 + 0.65 * (0.5 + 0.5 * pulse);
    live.inputs.scroll.value = scroll;
    liveMarker.inputs.pulse.value = 1;
    liveMarker.inputs.scroll.value = 0;
  });

  const markerOffset = props.direction === 'down' ? -props.radius * 1.45 : props.radius * 1.45;
  const markerRotation: [number, number, number] = props.direction === 'down' ? [Math.PI, 0, 0] : [0, 0, 0];

  return (
    <group>
      <mesh>
        <sphereGeometry args={[props.radius, 64, 48]} />
        <primitive object={handles.material} attach="material" />
      </mesh>
      {props.direction === 'level' ? null : (
        <mesh position={[0, markerOffset, 0]} rotation={markerRotation}>
          <coneGeometry args={[props.radius * 0.1, props.radius * 0.16, 3]} />
          <primitive object={marker.material} attach="material" />
        </mesh>
      )}
    </group>
  );
}

export interface AtmosphereShellProps {
  rimColor: string;
  dayChange: number | null;
  changeScale: number;
  restPeriodSeconds: number;
  emissive: number;
  /** Fresnel power. Higher hugs the limb. */
  power: number;
  radius: number;
  reducedMotion: boolean;
}

/** Separate additive atmosphere when the scene wants it on its own mesh. One draw. */
export function AtmosphereShell(props: AtmosphereShellProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const truth = useTruthState();
  const held = useRef<ReturnType<typeof createAtmosphereMaterial> | null>(null);
  if (held.current === null) held.current = createAtmosphereMaterial();
  const handles = held.current;

  useEffect(() => () => {
    held.current?.material.dispose();
  }, []);

  useFrame(({ clock }) => {
    const live = held.current;
    if (live === null) return;
    const period = reduced
      ? null
      : breathePeriod(props.dayChange, props.restPeriodSeconds, props.changeScale);
    const pulse = breatheSample(clock.elapsedTime, period);
    const truthAmount = truth.active ? truth.desaturation : 0;
    applyStarLook(live, props.rimColor, props.rimColor, props.rimColor, 1, false, props.emissive, truthAmount);
    live.inputs.pulse.value = period === null ? 0.2 : 0.35 + 0.65 * (0.5 + 0.5 * pulse);
    live.inputs.scroll.value = period === null ? 0 : clock.elapsedTime;
    const power = live.material.uniforms.uPower;
    if (power) power.value = props.power;
    live.material.wireframe = truth.active;
  });

  return (
    <mesh>
        <sphereGeometry args={[props.radius, 64, 48]} />
      <primitive object={handles.material} attach="material" />
    </mesh>
  );
}
