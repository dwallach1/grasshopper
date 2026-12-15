'use client';

/* eslint-disable react-hooks/immutability -- three.js uniforms are mutable GPU state. */

import { useEffect, useMemo, useRef } from 'react';
import { Group, Vector3 } from 'three';
import { useFrame, useThree } from '@react-three/fiber';

import { useHorizonBus } from '../horizon-bus';
import { applyHorizonColors, createHorizonMaterial } from '../materials/horizon';
import { useReducedMotion } from '../reduced-motion';
import { horizonAlert } from '../signals';
import { useTruthState } from '../truth';
import type { AngleDepth } from '../angle-stamp';

export interface HorizonAlert {
  /** Radians in the ring's local XY plane. 0 is +X. */
  angle: number;
  /** Remaining fraction to the stop. Null is not stored. */
  gapToStop: number | null;
}

export interface EventHorizonProps {
  /** Bus slot. The lens pass reads the same index. */
  slot: number;
  radius: number;
  /** Thickness of the bright core, in world units. */
  tube: number;
  /** Soft SDF falloff around the core, in world units. */
  halo: number;
  horizonColor: string;
  emberColor: string;
  emissive: number;
  /** Names inside this fraction of the stop redden the ring at their angle. */
  alertGap: number;
  alerts: readonly HorizonAlert[];
  scars: readonly AngleDepth[];
  /** Ripple age in seconds. Null means no breach is in progress. */
  rippleAgeSeconds: number | null;
  rippleDurationSeconds: number;
  rippleAngle: number;
  /** UV pull applied to stars beside the ring. */
  lensStrength: number;
  /** Width of that pull, in UV. */
  lensBand: number;
  /** When true, the lens pass draws the photon ring after bending the stars. */
  lensGlow: boolean;
  rotation: readonly [number, number, number];
  reducedMotion: boolean;
}

/**
 * Stop ring. One draw for the band. Each frame it publishes its screen-space
 * circle on the horizon bus so `HorizonLensing` can bend the stars behind it.
 */
export function EventHorizon(props: EventHorizonProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const truth = useTruthState();
  const bus = useHorizonBus();
  const group = useRef<Group>(null);
  const handles = useMemo(() => createHorizonMaterial(), []);
  const { camera } = useThree();
  const scratch = useMemo(
    () => ({
      center: new Vector3(),
      edge: new Vector3(),
      right: new Vector3(),
      centerNdc: new Vector3(),
      edgeNdc: new Vector3(),
    }),
    [],
  );

  useEffect(() => () => {
    handles.material.dispose();
    handles.inputs.scars.dispose();
  }, [handles]);

  useEffect(() => {
    handles.setScars(props.scars);
  }, [handles, props.scars]);

  useFrame(({ clock }) => {
    const truthAmount = truth.active ? truth.desaturation : 0;
    applyHorizonColors(handles, props.horizonColor, props.emberColor, props.emissive, truthAmount, reduced);
    let best = 0;
    let bestAngle = 0;
    for (const alert of props.alerts) {
      const strength = horizonAlert(alert.gapToStop, props.alertGap);
      if (strength > best) {
        best = strength;
        bestAngle = alert.angle;
      }
    }
    handles.inputs.radius.value = props.radius;
    handles.inputs.core.value = props.tube;
    handles.inputs.halo.value = props.halo;
    handles.inputs.alert.value = best;
    handles.inputs.alertAngle.value = bestAngle;
    handles.inputs.pulse.value = best;
    handles.inputs.time.value = reduced ? 0 : clock.elapsedTime;
    handles.inputs.rippleAge.value = props.rippleAgeSeconds === null ? -1 : props.rippleAgeSeconds;
    handles.inputs.rippleDuration.value = props.rippleDurationSeconds;
    handles.inputs.rippleAngle.value = props.rippleAngle;

    const ring = bus?.rings[props.slot];
    const node = group.current;
    if (!ring || !node) return;
    node.getWorldPosition(scratch.center);
    scratch.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    scratch.edge.copy(scratch.center).addScaledVector(scratch.right, props.radius);
    scratch.centerNdc.copy(scratch.center).project(camera);
    scratch.edgeNdc.copy(scratch.edge).project(camera);
    const behind = scratch.centerNdc.z < -1 || scratch.centerNdc.z > 1;
    ring.nx = scratch.centerNdc.x * 0.5 + 0.5;
    ring.ny = scratch.centerNdc.y * 0.5 + 0.5;
    ring.radius = Math.hypot(
      scratch.edgeNdc.x - scratch.centerNdc.x,
      scratch.edgeNdc.y - scratch.centerNdc.y,
    ) * 0.5;
    ring.strength = behind ? 0 : props.lensStrength;
    ring.band = props.lensBand;
    ring.alert = best;
    ring.alertAngle = bestAngle;
    ring.core = props.tube / Math.max(props.radius, 0.0001) * ring.radius;
    ring.halo = props.halo / Math.max(props.radius, 0.0001) * ring.radius;
    ring.glow = props.lensGlow ? 1 : 0;
    const scar = props.scars[0];
    ring.scarAngle = scar ? scar.angle : 0;
    ring.scarDepth = scar ? scar.depth : 0;
  });

  const span = props.radius * 2 + props.halo * 8;

  return (
    <group ref={group} rotation={props.rotation}>
      <mesh visible={!props.lensGlow}>
        <planeGeometry args={[span, span]} />
        <primitive object={handles.material} attach="material" />
      </mesh>
    </group>
  );
}
