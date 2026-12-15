'use client';

/* eslint-disable react-hooks/immutability -- post effect uniforms are mutable GPU state. */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BlendFunction, Effect } from 'postprocessing';
import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  RGBAFormat,
  Uniform,
  UnsignedByteType,
} from 'three';

import { hexChannels } from '../shaders/color';
import { useTruthState } from '../shaders/truth';
import { NIGHTFALL_LUT_BINS, writeNightfallLut } from './nightfall-lut';

const NIGHTFALL_FRAGMENT = /* glsl */ `
uniform sampler2D uLut;
uniform float uMix;
uniform float uWhite;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float luma = dot(inputColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 curve = texture2D(uLut, vec2(clamp(luma / max(uWhite, 0.0001), 0.0, 1.0), 0.5)).rgb;
  float peak = max(max(inputColor.r, inputColor.g), max(inputColor.b, 0.0001));
  vec3 chroma = inputColor.rgb / peak;
  vec3 graded = curve * chroma * (peak / max(luma, 0.0001));
  outputColor = vec4(mix(inputColor.rgb, graded, clamp(uMix, 0.0, 1.0)), inputColor.a);
}
`;

const EXPOSURE_FRAGMENT = /* glsl */ `
uniform float uExposure;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb * uExposure, inputColor.a);
}
`;

const TRUTH_FRAGMENT = /* glsl */ `
uniform float uAmount;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float luma = dot(inputColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  outputColor = vec4(mix(inputColor.rgb, vec3(luma), clamp(uAmount, 0.0, 1.0)), inputColor.a);
}
`;

export interface NightfallGradeProps {
  /** 0 is the day grade. 1 is the full nightfall LUT. */
  mix: number;
  /** Luminance that maps to the last LUT bin. Bloom highlights sit above 1. */
  white: number;
  /** Cool shadow tint, hex. */
  shadow: string;
  /** Highlight tint, hex. */
  lift: string;
  /** How far the ramp is pulled down. 0 leaves the LUT at the tinted ramp. */
  dim: number;
}

export class NightfallEffect extends Effect {
  readonly mix: Uniform;
  readonly white: Uniform;
  readonly lut: DataTexture;

  constructor() {
    const data = new Uint8Array(NIGHTFALL_LUT_BINS * 4);
    const lut = new DataTexture(data, NIGHTFALL_LUT_BINS, 1, RGBAFormat, UnsignedByteType);
    lut.minFilter = LinearFilter;
    lut.magFilter = LinearFilter;
    lut.wrapS = ClampToEdgeWrapping;
    lut.wrapT = ClampToEdgeWrapping;
    lut.needsUpdate = true;
    const mix = new Uniform(0);
    const white = new Uniform(1);
    const uniforms = new Map<string, Uniform>();
    uniforms.set('uLut', new Uniform(lut));
    uniforms.set('uMix', mix);
    uniforms.set('uWhite', white);
    super('OrreryNightfall', NIGHTFALL_FRAGMENT, {
      blendFunction: BlendFunction.SET,
      uniforms,
    });
    this.mix = mix;
    this.white = white;
    this.lut = lut;
  }

  writeGrade(shadow: string, lift: string, dim: number): boolean {
    const shadowRgb = hexChannels(shadow);
    const liftRgb = hexChannels(lift);
    const image = this.lut.image;
    if (!shadowRgb || !liftRgb || !(image.data instanceof Uint8Array)) return false;
    writeNightfallLut(image.data, shadowRgb, liftRgb, dim);
    this.lut.needsUpdate = true;
    return true;
  }
}

export function NightfallGrade(props: NightfallGradeProps) {
  const effect = useMemo(() => new NightfallEffect(), []);
  useEffect(() => () => {
    effect.lut.dispose();
    effect.dispose();
  }, [effect]);
  useEffect(() => {
    effect.writeGrade(props.shadow, props.lift, props.dim);
  }, [effect, props.dim, props.lift, props.shadow]);
  useFrame(() => {
    effect.mix.value = props.mix;
    effect.white.value = props.white;
  });
  return <primitive object={effect} />;
}

export class ExposureEffect extends Effect {
  readonly exposure: Uniform;

  constructor(exposure: number) {
    const uniform = new Uniform(exposure);
    const uniforms = new Map<string, Uniform>();
    uniforms.set('uExposure', uniform);
    super('OrreryExposure', EXPOSURE_FRAGMENT, {
      blendFunction: BlendFunction.SET,
      uniforms,
    });
    this.exposure = uniform;
  }
}

export function ExposureGrade({ exposure }: { exposure: number }) {
  const effect = useMemo(() => new ExposureEffect(exposure), [exposure]);
  useFrame(() => {
    effect.exposure.value = exposure;
  });
  return <primitive object={effect} />;
}

export class TruthGradeEffect extends Effect {
  readonly amount: Uniform;

  constructor() {
    const amount = new Uniform(0);
    const uniforms = new Map<string, Uniform>();
    uniforms.set('uAmount', amount);
    super('OrreryTruthGrade', TRUTH_FRAGMENT, {
      blendFunction: BlendFunction.SET,
      uniforms,
    });
    this.amount = amount;
  }
}

/** Desaturates the composited image while the truth layer is active. */
export function TruthGrade() {
  const truth = useTruthState();
  const effect = useMemo(() => new TruthGradeEffect(), []);
  useFrame(() => {
    effect.amount.value = truth.active ? truth.desaturation : 0;
  });
  if (!truth.active) return null;
  return <primitive object={effect} />;
}
