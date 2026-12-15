import {
  AdditiveBlending,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  LinearFilter,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
} from 'three';

import { stampAngles, type AngleDepth } from '../angle-stamp';
import { parseHexColor } from '../color';
import { TRUTH_MIX } from '../glsl';
import { ORRERY_BUDGET } from '../tokens';

export interface HorizonMaterialInputs {
  horizon: Color;
  ember: Color;
  emissive: { value: number };
  radius: { value: number };
  core: { value: number };
  halo: { value: number };
  alertAngle: { value: number };
  alert: { value: number };
  pulse: { value: number };
  time: { value: number };
  rippleAge: { value: number };
  rippleDuration: { value: number };
  rippleAngle: { value: number };
  truth: { value: number };
  reduced: { value: number };
  scars: DataTexture;
}

const HORIZON_VERTEX = /* glsl */ `
varying vec2 vPlane;
void main() {
  vPlane = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HORIZON_FRAGMENT = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uEmber;
uniform float uEmissive;
uniform float uRadius;
uniform float uCore;
uniform float uHalo;
uniform float uAlertAngle;
uniform float uAlert;
uniform float uPulse;
uniform float uTime;
uniform sampler2D uScars;
uniform float uRippleAge;
uniform float uRippleDuration;
uniform float uRippleAngle;
uniform float uTruth;
uniform float uReduced;
varying vec2 vPlane;
${TRUTH_MIX}
void main() {
  float dist = length(vPlane);
  float signedDistance = dist - uRadius;
  float core = exp(-pow(signedDistance / max(uCore, 0.0004), 2.0));
  float halo = exp(-abs(signedDistance) / max(uHalo, 0.0008));
  float ang = atan(vPlane.y, vPlane.x);
  float delta = abs(atan(sin(ang - uAlertAngle), cos(ang - uAlertAngle)));
  float hotspot = exp(-delta * delta * 22.0) * clamp(uAlert, 0.0, 1.0);
  float scar = texture2D(uScars, vec2(fract((ang + 3.14159265) / 6.2831853), 0.5)).r;
  float pulse = uReduced > 0.5 ? 1.0 : 0.86 + 0.14 * sin(uTime * 2.2) * max(hotspot, uPulse);
  float ripple = 0.0;
  if (uRippleAge >= 0.0 && uRippleDuration > 0.0) {
    float wave = clamp(uRippleAge / uRippleDuration, 0.0, 1.0);
    float rippleDelta = abs(atan(sin(ang - uRippleAngle), cos(ang - uRippleAngle)));
    float ringWave = exp(-pow((signedDistance - wave * uHalo * 4.0) / uCore, 2.0));
    ripple = exp(-rippleDelta * rippleDelta * 36.0) * ringWave * (1.0 - wave);
  }
  vec3 tint = mix(uHorizon, uEmber, hotspot);
  vec3 color = tint * halo * 0.55 + mix(tint, vec3(1.0), 0.72) * core;
  color += tint * ripple * 1.4;
  color *= mix(1.0, 0.18, scar);
  color *= uEmissive * pulse;
  color = orreryTruth(color, uTruth);
  float alpha = clamp(halo * 0.72 + core + ripple, 0.0, 1.0);
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

export interface HorizonMaterialHandles {
  material: ShaderMaterial;
  inputs: HorizonMaterialInputs;
  setScars: (scars: readonly AngleDepth[]) => void;
}

function scarTexture(): DataTexture {
  const data = stampAngles([], ORRERY_BUDGET.scarBins);
  const texture = new DataTexture(data, ORRERY_BUDGET.scarBins, 1, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Luminous stop ring. Angle 0 is local +X, increasing toward local +Y. */
export function createHorizonMaterial(): HorizonMaterialHandles {
  const scars = scarTexture();
  const inputs: HorizonMaterialInputs = {
    horizon: new Color(),
    ember: new Color(),
  emissive: { value: 1 },
  radius: { value: 1 },
  core: { value: 0.008 },
  halo: { value: 0.06 },
  alertAngle: { value: 0 },
    alert: { value: 0 },
    pulse: { value: 0 },
    time: { value: 0 },
    rippleAge: { value: -1 },
    rippleDuration: { value: 1 },
    rippleAngle: { value: 0 },
    truth: { value: 0 },
    reduced: { value: 0 },
    scars,
  };
  const material = new ShaderMaterial({
    uniforms: {
      uHorizon: { value: inputs.horizon },
      uEmber: { value: inputs.ember },
      uEmissive: inputs.emissive,
      uRadius: inputs.radius,
      uCore: inputs.core,
      uHalo: inputs.halo,
      uAlertAngle: inputs.alertAngle,
      uAlert: inputs.alert,
      uPulse: inputs.pulse,
      uTime: inputs.time,
      uScars: { value: scars },
      uRippleAge: inputs.rippleAge,
      uRippleDuration: inputs.rippleDuration,
      uRippleAngle: inputs.rippleAngle,
      uTruth: inputs.truth,
      uReduced: inputs.reduced,
    },
    vertexShader: HORIZON_VERTEX,
    fragmentShader: HORIZON_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  return {
    material,
    inputs,
    setScars(next) {
      const stamped = stampAngles(next, ORRERY_BUDGET.scarBins);
    const image = scars.image;
    const pixels = image.data;
    if (pixels instanceof Uint8Array) pixels.set(stamped);
      scars.needsUpdate = true;
    },
  };
}

export function applyHorizonColors(
  handles: HorizonMaterialHandles,
  horizonHex: string,
  emberHex: string,
  emissive: number,
  truth: number,
  reduced: boolean,
): boolean {
  const horizonOk = parseHexColor(horizonHex, handles.inputs.horizon);
  const emberOk = parseHexColor(emberHex, handles.inputs.ember);
  if (!horizonOk || !emberOk) return false;
  handles.inputs.emissive.value = Number.isFinite(emissive) ? emissive : 0;
  handles.inputs.truth.value = truth;
  handles.inputs.reduced.value = reduced ? 1 : 0;
  handles.material.wireframe = truth > 0.5;
  return true;
}
