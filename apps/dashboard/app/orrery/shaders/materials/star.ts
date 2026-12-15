import {
  AdditiveBlending,
  Color,
  NormalBlending,
  ShaderMaterial,
  FrontSide,
  DoubleSide,
} from 'three';

import { parseHexColor } from '../color';
import { MESH_VERTEX, TRUTH_MIX } from '../glsl';

export interface StarMaterialInputs {
  core: Color;
  rim: Color;
  tint: Color;
  saturation: { value: number };
  hollow: { value: number };
  pulse: { value: number };
  scroll: { value: number };
  emissive: { value: number };
  truth: { value: number };
}

const STAR_FRAGMENT = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uRim;
uniform vec3 uTint;
uniform float uSaturation;
uniform float uHollow;
uniform float uPulse;
uniform float uScroll;
uniform float uEmissive;
uniform float uTruth;
varying vec3 vNormal;
varying vec3 vView;
${TRUTH_MIX}
void main() {
  vec3 normal = normalize(vNormal);
  vec3 view = normalize(vView);
  float facing = clamp(dot(normal, view), 0.0, 1.0);
  float fresnel = pow(1.0 - facing, 3.2);
  float limb = pow(facing, 0.42);
  float latitude = normal.y * 0.5 + 0.5;
  float band = 0.5 + 0.5 * sin(latitude * 6.28318 + uScroll);
  vec3 body = mix(uCore, uTint, clamp(uSaturation, 0.0, 1.0));
  vec3 color = body * limb;
  color += body * pow(facing, 8.0) * 0.28;
  color += uRim * fresnel * (0.22 + 0.78 * uPulse);
  color += uRim * band * fresnel * uPulse * 0.18;
  float shell = smoothstep(0.0, 0.72, fresnel);
  float alpha = mix(1.0, shell, clamp(uHollow, 0.0, 1.0));
  color *= uEmissive;
  color = orreryTruth(color, uTruth);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
uniform vec3 uRim;
uniform float uPulse;
uniform float uScroll;
uniform float uEmissive;
uniform float uPower;
uniform float uTruth;
varying vec3 vNormal;
varying vec3 vView;
${TRUTH_MIX}
void main() {
  vec3 normal = normalize(vNormal);
  float fresnel = pow(1.0 - max(dot(normal, normalize(vView)), 0.0), uPower);
  float band = 0.5 + 0.5 * sin(normal.y * 8.0 + uScroll);
  float alpha = fresnel * (0.25 + 0.75 * band * uPulse);
  vec3 color = orreryTruth(uRim * uEmissive, uTruth);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

export interface StarMaterialHandles {
  material: ShaderMaterial;
  inputs: StarMaterialInputs;
}

function starInputs(): StarMaterialInputs {
  return {
    core: new Color(),
    rim: new Color(),
    tint: new Color(),
    saturation: { value: 0 },
    hollow: { value: 0 },
    pulse: { value: 0 },
    scroll: { value: 0 },
    emissive: { value: 1 },
    truth: { value: 0 },
  };
}

/** One-draw star: limb, fresnel rim, and a band whose scroll is the day-change pulse. */
export function createStarMaterial(): StarMaterialHandles {
  const inputs = starInputs();
  const material = new ShaderMaterial({
    uniforms: {
      uCore: { value: inputs.core },
      uRim: { value: inputs.rim },
      uTint: { value: inputs.tint },
      uSaturation: inputs.saturation,
      uHollow: inputs.hollow,
      uPulse: inputs.pulse,
      uScroll: inputs.scroll,
      uEmissive: inputs.emissive,
      uTruth: inputs.truth,
    },
    vertexShader: MESH_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
  });
  return { material, inputs };
}

/** Additive shell for a second mesh when the scene wants the atmosphere separate. */
export function createAtmosphereMaterial(): StarMaterialHandles {
  const inputs = starInputs();
  const power = { value: 2.2 };
  const material = new ShaderMaterial({
    uniforms: {
      uCore: { value: inputs.core },
      uRim: { value: inputs.rim },
      uTint: { value: inputs.tint },
      uSaturation: inputs.saturation,
      uHollow: inputs.hollow,
      uPulse: inputs.pulse,
      uScroll: inputs.scroll,
      uEmissive: inputs.emissive,
      uTruth: inputs.truth,
      uPower: power,
    },
    vertexShader: MESH_VERTEX,
    fragmentShader: ATMOSPHERE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: FrontSide,
  });
  return { material, inputs };
}

export function applyStarLook(
  handles: StarMaterialHandles,
  coreHex: string,
  rimHex: string,
  tintHex: string,
  saturation: number,
  hollow: boolean,
  emissive: number,
  truth: number,
): boolean {
  const coreOk = parseHexColor(coreHex, handles.inputs.core);
  const rimOk = parseHexColor(rimHex, handles.inputs.rim);
  const tintOk = parseHexColor(tintHex, handles.inputs.tint);
  if (!coreOk || !rimOk || !tintOk) return false;
  handles.inputs.saturation.value = Number.isFinite(saturation) ? saturation : 0;
  handles.inputs.hollow.value = hollow ? 1 : 0;
  handles.inputs.emissive.value = Number.isFinite(emissive) ? emissive : 0;
  handles.inputs.truth.value = truth;
  handles.material.wireframe = truth > 0.5;
  handles.material.depthWrite = !hollow && truth < 0.5;
  handles.material.blending = NormalBlending;
  handles.material.side = hollow ? DoubleSide : FrontSide;
  handles.material.transparent = hollow || truth > 0;
  return true;
}
