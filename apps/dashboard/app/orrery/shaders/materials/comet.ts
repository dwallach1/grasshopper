import { AdditiveBlending, Color, ShaderMaterial } from 'three';

import { parseHexColor } from '../color';
import { TRUTH_MIX } from '../glsl';

const TAIL_VERTEX = /* glsl */ `
attribute float aAlong;
attribute float aSeed;
uniform float uTime;
uniform float uLength;
uniform float uSpread;
uniform float uReduced;
varying float vAlong;
void main() {
  float along = clamp(aAlong, 0.0, 1.0);
  float wobble = (aSeed - 0.5) * uSpread * (1.0 - along);
  float drift = uReduced > 0.5 ? 0.0 : sin(uTime * 1.4 + aSeed * 12.0) * wobble;
  vec3 local = vec3(-along * uLength, wobble * 0.35, drift * 0.15);
  vec4 world = modelMatrix * vec4(local, 1.0);
  vec4 view = viewMatrix * world;
  gl_Position = projectionMatrix * view;
  gl_PointSize = (7.0 * (1.0 - along) + 1.2) * (70.0 / max(-view.z, 0.25));
  vAlong = along;
}
`;

const TAIL_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uEmissive;
uniform float uFlicker;
uniform float uTime;
uniform float uReduced;
uniform float uTruth;
varying float vAlong;
${TRUTH_MIX}
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r = dot(pc, pc);
  if (r > 1.0) discard;
  float falloff = exp(-r * 2.6);
  float fade = pow(1.0 - vAlong, 1.35) * falloff;
  float flick = uReduced > 0.5 ? 1.0 : 1.0 - uFlicker + uFlicker * (0.5 + 0.5 * sin(uTime * 7.0 + vAlong * 16.0));
  vec3 color = orreryTruth(uColor * uEmissive * flick, uTruth);
  gl_FragColor = vec4(color, fade);
}
`;

export interface CometTailHandles {
  material: ShaderMaterial;
  color: Color;
  emissive: { value: number };
  flicker: { value: number };
  time: { value: number };
  length: { value: number };
  spread: { value: number };
  reduced: { value: number };
  truth: { value: number };
}

export function createCometTailMaterial(): CometTailHandles {
  const color = new Color();
  const emissive = { value: 1 };
  const flicker = { value: 0.2 };
  const time = { value: 0 };
  const length = { value: 1 };
  const spread = { value: 0.08 };
  const reduced = { value: 0 };
  const truth = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: {
      uColor: { value: color },
      uEmissive: emissive,
      uFlicker: flicker,
      uTime: time,
      uLength: length,
      uSpread: spread,
      uReduced: reduced,
      uTruth: truth,
    },
    vertexShader: TAIL_VERTEX,
    fragmentShader: TAIL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  return { material, color, emissive, flicker, time, length, spread, reduced, truth };
}

export function applyCometTailColor(handles: CometTailHandles, hex: string, emissive: number, truth: number): boolean {
  if (!parseHexColor(hex, handles.color)) return false;
  handles.emissive.value = Number.isFinite(emissive) ? emissive : 0;
  handles.truth.value = truth;
  handles.material.wireframe = false;
  return true;
}
