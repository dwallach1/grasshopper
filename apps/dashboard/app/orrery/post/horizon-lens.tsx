'use client';

/* eslint-disable react-hooks/immutability -- lens uniforms are mutable GPU state. */

import { useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BlendFunction, Effect } from 'postprocessing';
import { Color, Uniform, Vector4 } from 'three';

import { parseHexColor } from '../shaders/color';

import { useHorizonBus } from '../shaders/horizon-bus';
import { ORRERY_BUDGET } from '../shaders/tokens';

const FRAGMENT = /* glsl */ `
uniform vec4 uRing0;
uniform vec4 uRing1;
uniform vec4 uRing2;
uniform vec4 uRing3;
uniform vec4 uMeta0;
uniform vec4 uMeta1;
uniform vec4 uMeta2;
uniform vec4 uMeta3;
uniform vec4 uScar0;
uniform vec4 uScar1;
uniform vec4 uScar2;
uniform vec4 uScar3;
uniform vec3 uHorizon;
uniform vec3 uEmber;
uniform float uEmissive;
uniform float uAspect;

vec2 orreryGravity(vec2 uv, vec4 ring, float band) {
  if (ring.w <= 0.0) return vec2(0.0);
  vec2 p = uv - ring.xy;
  p.x *= uAspect;
  float dist = length(p);
  float photon = max(ring.z, 0.0001);
  float signedDistance = dist - photon;
  vec2 dir = dist > 0.00008 ? p / dist : vec2(0.0);
  float lobe = exp(-pow(signedDistance / max(band, 0.0001), 2.0));
  float reach = photon / max(dist, photon * 0.35);
  float grav = ring.w * lobe * reach * smoothstep(photon * 0.04, photon * 0.5, dist);
  vec2 offset = dir * grav * sign(signedDistance);
  offset.x /= uAspect;
  return offset;
}

vec3 orreryPhoton(vec2 uv, vec4 ring, vec4 meta, vec4 scar) {
  if (scar.z <= 0.0) return vec3(0.0);
  vec2 p = uv - ring.xy;
  p.x *= uAspect;
  float dist = length(p);
  float signedDistance = dist - ring.z;
  float core = exp(-pow(signedDistance / max(meta.z, 0.0002), 2.0));
  float halo = exp(-abs(signedDistance) / max(meta.w, 0.0004));
  float ang = atan(p.y, p.x);
  float delta = abs(atan(sin(ang - scar.x), cos(ang - scar.x)));
  float notch = exp(-delta * delta * 48.0) * scar.y;
  float alertDelta = abs(atan(sin(ang - scar.w), cos(ang - scar.w)));
  float hotspot = exp(-alertDelta * alertDelta * 28.0) * clamp(meta.y, 0.0, 1.0);
  vec3 tint = mix(uHorizon, uEmber, hotspot);
  vec3 glow = tint * halo * 0.42 + mix(tint, vec3(1.0), 0.78) * core;
  glow *= mix(1.0, 0.2, notch);
  return glow * uEmissive;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 next = uv;
  next -= orreryGravity(uv, uRing0, uMeta0.x);
  next -= orreryGravity(uv, uRing1, uMeta1.x);
  next -= orreryGravity(uv, uRing2, uMeta2.x);
  next -= orreryGravity(uv, uRing3, uMeta3.x);
  vec3 color = texture2D(inputBuffer, next).rgb;
  color += orreryPhoton(uv, uRing0, uMeta0, uScar0);
  color += orreryPhoton(uv, uRing1, uMeta1, uScar1);
  color += orreryPhoton(uv, uRing2, uMeta2, uScar2);
  color += orreryPhoton(uv, uRing3, uMeta3, uScar3);
  outputColor = vec4(color, inputColor.a);
}
`;

/**
 * Screen-space lens. Ring data is whatever `EventHorizon` published on the bus
 * this frame: center, radius, strength, band, and alert. Empty slots pull nothing.
 */
export class HorizonLensEffect extends Effect {
  readonly rings: Vector4[];
  readonly metas: Vector4[];
  readonly scars: Vector4[];
  readonly aspect: Uniform;
  readonly horizon: Color;
  readonly ember: Color;
  readonly emissive: Uniform;

  constructor() {
    const rings = Array.from({ length: ORRERY_BUDGET.horizonLensSlots }, () => new Vector4(0.5, 0.5, 0, 0));
    const metas = Array.from({ length: ORRERY_BUDGET.horizonLensSlots }, () => new Vector4(0.02, 0, 0.004, 0.02));
    const scars = Array.from({ length: ORRERY_BUDGET.horizonLensSlots }, () => new Vector4(0, 0, 0, 0));
    const aspect = new Uniform(1);
    const horizon = new Color();
    const ember = new Color();
    const emissive = new Uniform(1);
    const uniforms = new Map<string, Uniform>();
    uniforms.set('uRing0', new Uniform(rings[0] ?? new Vector4()));
    uniforms.set('uRing1', new Uniform(rings[1] ?? new Vector4()));
    uniforms.set('uRing2', new Uniform(rings[2] ?? new Vector4()));
    uniforms.set('uRing3', new Uniform(rings[3] ?? new Vector4()));
    uniforms.set('uMeta0', new Uniform(metas[0] ?? new Vector4()));
    uniforms.set('uMeta1', new Uniform(metas[1] ?? new Vector4()));
    uniforms.set('uMeta2', new Uniform(metas[2] ?? new Vector4()));
    uniforms.set('uMeta3', new Uniform(metas[3] ?? new Vector4()));
    uniforms.set('uScar0', new Uniform(scars[0] ?? new Vector4()));
    uniforms.set('uScar1', new Uniform(scars[1] ?? new Vector4()));
    uniforms.set('uScar2', new Uniform(scars[2] ?? new Vector4()));
    uniforms.set('uScar3', new Uniform(scars[3] ?? new Vector4()));
    uniforms.set('uAspect', aspect);
    uniforms.set('uHorizon', new Uniform(horizon));
    uniforms.set('uEmber', new Uniform(ember));
    uniforms.set('uEmissive', emissive);
    super('OrreryHorizonLens', FRAGMENT, {
      blendFunction: BlendFunction.SET,
      uniforms,
    });
    this.rings = rings;
    this.metas = metas;
    this.scars = scars;
    this.aspect = aspect;
    this.horizon = horizon;
    this.ember = ember;
    this.emissive = emissive;
  }
}

export interface HorizonLensingProps {
  horizonColor: string;
  emberColor: string;
  emissive: number;
}

/**
 * Gravitational lens. Stars beside a stop ring slide along the radial field,
 * and the photon ring is drawn after the bend so the line stays sharp.
 */
export function HorizonLensing({ horizonColor, emberColor, emissive }: HorizonLensingProps) {
  const bus = useHorizonBus();
  const effect = useMemo(() => new HorizonLensEffect(), []);
  const size = useThree((state) => state.size);

  useFrame(() => {
    effect.aspect.value = size.width / Math.max(1, size.height);
    parseHexColor(horizonColor, effect.horizon);
    parseHexColor(emberColor, effect.ember);
    effect.emissive.value = emissive;
    for (let i = 0; i < ORRERY_BUDGET.horizonLensSlots; i += 1) {
      const ring = bus?.rings[i];
      const slot = effect.rings[i];
      const meta = effect.metas[i];
      const scar = effect.scars[i];
      if (!slot || !meta || !scar) continue;
      if (!ring) {
        slot.set(0.5, 0.5, 0, 0);
        meta.set(0.02, 0, 0.004, 0.02);
        scar.set(0, 0, 0, 0);
        continue;
      }
      slot.set(ring.nx, ring.ny, ring.radius, ring.strength);
      meta.set(ring.band, ring.alert, Math.max(ring.core, 0.0008), Math.max(ring.halo, 0.002));
      scar.set(ring.scarAngle, ring.scarDepth, ring.glow, ring.alertAngle);
    }
  });

  return <primitive object={effect} />;
}
