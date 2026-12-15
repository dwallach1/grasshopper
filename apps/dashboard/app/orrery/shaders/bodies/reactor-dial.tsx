'use client';

/* eslint-disable react-hooks/immutability -- three.js uniforms are mutable GPU state. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';

import { applyReactorColors, createReactorMaterial } from '../materials/reactor';
import { ORRERY_BUDGET } from '../tokens';
import { useTruthState } from '../truth';

export interface ReactorDialProps {
  /** Null when deployment was not stored. The arc is omitted and the track hatches. */
  deployedPct: number | null;
  targetLow: number;
  targetHigh: number;
  /** Start of the red-hatched no-go zone, as a fraction of the dial. */
  noGoPct: number;
  socketCount: number;
  socketsFilled: number;
  goldSocketCount: number;
  goldSocketsFilled: number;
  /** Open risk as a fraction of `riskCap`. Null omits the inner arc. */
  riskUsed: number | null;
  riskCap: number | null;
  trackColor: string;
  deployedColor: string;
  targetColor: string;
  noGoColor: string;
  goldColor: string;
  socketColor: string;
  voidColor: string;
  inkColor: string;
  /** World size of the quad. */
  size: number;
}

/**
 * Deployment dial as one SDF quad. Socket loops are capped at the iPhone budget
 * (8 equity, 4 gold). Counts above that are clamped, not silently drawn.
 */
export function ReactorDial(props: ReactorDialProps) {
  const truth = useTruthState();
  const handles = useMemo(() => createReactorMaterial(), []);

  useEffect(() => () => {
    handles.material.dispose();
  }, [handles.material]);

  useFrame(() => {
    const colorsOk = applyReactorColors(handles, [
      props.trackColor,
      props.deployedColor,
      props.targetColor,
      props.noGoColor,
      props.goldColor,
      props.socketColor,
      props.voidColor,
      props.inkColor,
    ]);
    handles.material.visible = colorsOk;
    handles.deployed.value = props.deployedPct ?? 0;
    handles.deployedKnown.value = props.deployedPct === null ? 0 : 1;
    handles.targetLow.value = props.targetLow;
    handles.targetHigh.value = props.targetHigh;
    handles.noGo.value = props.noGoPct;
    handles.sockets.value = Math.min(ORRERY_BUDGET.reactorSockets, Math.max(0, props.socketCount));
    handles.socketsFilled.value = props.socketsFilled;
    handles.goldSockets.value = Math.min(ORRERY_BUDGET.reactorGoldSockets, Math.max(0, props.goldSocketCount));
    handles.goldFilled.value = props.goldSocketsFilled;
    const riskKnown = props.riskUsed !== null && props.riskCap !== null && props.riskCap > 0;
    handles.riskKnown.value = riskKnown ? 1 : 0;
    handles.risk.value = riskKnown && props.riskUsed !== null && props.riskCap !== null
      ? props.riskUsed / props.riskCap
      : 0;
    handles.material.wireframe = truth.active;
  });

  return (
    <mesh>
      <planeGeometry args={[props.size, props.size]} />
      <primitive object={handles.material} attach="material" />
    </mesh>
  );
}
