'use client';

/* eslint-disable react-hooks/immutability, react-hooks/exhaustive-deps -- three.js uniforms are mutable GPU state. */

import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial } from 'three';
import { useFrame } from '@react-three/fiber';

import { parseHexColor } from '../color';
import { TRUTH_MIX } from '../glsl';
import { useReducedMotion } from '../reduced-motion';
import { clampCount, emberVisible } from '../signals';
import { ORRERY_BUDGET } from '../tokens';
import { useTruthState } from '../truth';

export interface EmberSource {
  id: string;
  origin: readonly [number, number, number];
  /** Point on the stop the trail streams toward. */
  horizon: readonly [number, number, number];
  /**
   * Remaining fraction of the path to the stop. 0 is on the line.
   * Null is not stored and draws no trail.
   */
  gapToStop: number | null;
}

export interface EmberTrailsProps {
  sources: readonly EmberSource[];
  /** Trails appear when `gapToStop` is between 0 and this fraction. Bible: 0.02. */
  emberGap: number;
  /** Points requested per near-line name. The total is capped at 4k. */
  perSource: number;
  color: string;
  emissive: number;
  /** World-unit width of the trail. */
  spread: number;
  /** Cycles per second along the trail. */
  speed: number;
  size: number;
  reducedMotion: boolean;
}

const EMBER_VERTEX = /* glsl */ `
attribute vec3 aOrigin;
attribute vec3 aTarget;
attribute float aPhase;
attribute float aSeed;
uniform float uTime;
uniform float uSpeed;
uniform float uSpread;
uniform float uSize;
uniform float uReduced;
varying float vFade;
varying float vAngle;
void main() {
  float along = uReduced > 0.5 ? aPhase : fract(aPhase + uTime * uSpeed);
  vec3 dir = aTarget - aOrigin;
  vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
  vec3 up = normalize(cross(side, dir) + vec3(0.0, 0.0001, 0.0));
  float curl = sin(along * 9.0 + aSeed * 18.0 + uTime * 0.6);
  float wobble = (aSeed - 0.5) * uSpread * (1.0 - along) * (0.35 + 0.65 * curl);
  vec3 p = aOrigin + dir * along + side * wobble + up * wobble * 0.45;
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = uSize * (1.05 - along * 0.45) * (42.0 / max(-view.z, 0.3));
  vFade = pow(1.0 - along, 1.15) * smoothstep(0.0, 0.04, along);
  vec3 viewDir = normalize((viewMatrix * vec4(dir, 0.0)).xyz);
  vAngle = atan(viewDir.y, viewDir.x);
}
`;

const EMBER_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uEmissive;
uniform float uTruth;
varying float vFade;
varying float vAngle;
${TRUTH_MIX}
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vAngle);
  float s = sin(vAngle);
  vec2 streak = vec2(c * pc.x + s * pc.y, -s * pc.x + c * pc.y);
  float body = exp(-streak.y * streak.y * 28.0) * exp(-streak.x * streak.x * 1.35);
  float head = exp(-dot(pc, pc) * 7.0);
  float alpha = (body * 0.85 + head * 0.55) * vFade;
  if (alpha < 0.02) discard;
  vec3 color = orreryTruth(uColor * uEmissive, uTruth);
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

/** One draw for every name inside the ember gap. Names outside it contribute nothing. */
export function EmberTrails(props: EmberTrailsProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const truth = useTruthState();
  const perSource = clampCount(props.perSource, ORRERY_BUDGET.embers);
  const geometry = useMemo(
    () => buildEmbers(props.sources, props.emberGap, perSource),
    [perSource, props.emberGap, props.sources],
  );
  const color = useMemo(() => new Color(), []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: props.speed },
          uSpread: { value: props.spread },
          uSize: { value: props.size },
          uReduced: { value: 0 },
          uColor: { value: color },
        uEmissive: { value: 1 },
        uTruth: { value: 0 },
      },
      vertexShader: EMBER_VERTEX,
      fragmentShader: EMBER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  [color],
);

  useEffect(() => () => {
    geometry?.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const time = material.uniforms.uTime;
    const reducedUniform = material.uniforms.uReduced;
    const speed = material.uniforms.uSpeed;
    const spread = material.uniforms.uSpread;
    const size = material.uniforms.uSize;
    const emissive = material.uniforms.uEmissive;
    const truthUniform = material.uniforms.uTruth;
    if (time) time.value = reduced ? 0 : clock.elapsedTime;
    if (reducedUniform) reducedUniform.value = reduced ? 1 : 0;
    if (speed) speed.value = props.speed;
    if (spread) spread.value = props.spread;
    if (size) size.value = props.size;
    if (emissive) emissive.value = props.emissive;
    if (truthUniform) truthUniform.value = truth.active ? truth.desaturation : 0;
    parseHexColor(props.color, color);
  });

  if (!geometry) return null;
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

function buildEmbers(
  sources: readonly EmberSource[],
  emberGap: number,
  perSource: number,
): BufferGeometry | null {
  if (perSource <= 0) return null;
  const active = sources.filter((source) => emberVisible(source.gapToStop, emberGap));
  const total = Math.min(ORRERY_BUDGET.embers, active.length * perSource);
  if (total === 0) return null;
  const position = new Float32Array(total * 3);
  const origin = new Float32Array(total * 3);
  const target = new Float32Array(total * 3);
  const phase = new Float32Array(total);
  const seed = new Float32Array(total);
  let cursor = 0;
  for (const source of active) {
    for (let i = 0; i < perSource && cursor < total; i += 1) {
      origin[cursor * 3] = source.origin[0];
      origin[cursor * 3 + 1] = source.origin[1];
      origin[cursor * 3 + 2] = source.origin[2];
      target[cursor * 3] = source.horizon[0];
      target[cursor * 3 + 1] = source.horizon[1];
      target[cursor * 3 + 2] = source.horizon[2];
      position[cursor * 3] = source.origin[0];
      position[cursor * 3 + 1] = source.origin[1];
      position[cursor * 3 + 2] = source.origin[2];
      phase[cursor] = (i + 0.5) / perSource;
      seed[cursor] = (i + 1) / (perSource + 1);
      cursor += 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aOrigin', new BufferAttribute(origin, 3));
  geometry.setAttribute('aTarget', new BufferAttribute(target, 3));
  geometry.setAttribute('aPhase', new BufferAttribute(phase, 1));
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 1));
  return geometry;
}
