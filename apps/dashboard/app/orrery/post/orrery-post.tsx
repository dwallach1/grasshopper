'use client';

/* eslint-disable react-hooks/immutability -- the composer owns tonemapping, so the renderer pass stays off. */

import { useEffect, useMemo, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import { Bloom, ChromaticAberration, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import { HalfFloatType, NoToneMapping, Vector2 } from 'three';

import { ExposureGrade, NightfallGrade, TruthGrade } from './grades';

export interface OrreryPostProps {
  /** Only emissive values above this bloom. The bible uses 1. */
  bloomLuminanceThreshold: number;
  bloomLuminanceSmoothing: number;
  bloomIntensity: number;
  bloomRadius: number;
  /** Half resolution is 0.5. */
  bloomResolutionScale: number;
  exposure: number;
  /** N8AO. Half resolution. Kept low so it grounds forms without fogging the void. */
  aoIntensity: number;
  aoRadius: number;
  aoColor: string;
  /** Film grain mix. 0 removes it (reduced motion). */
  grainOpacity: number;
  nightfallMix: number;
  nightfallWhite: number;
  nightfallShadow: string;
  nightfallLift: string;
  nightfallDim: number;
  /** Edge-only split, in UV. Radial modulation keeps the center clean. */
  chromaticOffset: number;
  chromaticModulation: number;
  vignetteOffset: number;
  vignetteDarkness: number;
  /** Extra passes, usually `HorizonLensing`, rendered before bloom. */
  children?: ReactNode;
}

/**
 * Home-scene post: contact AO, lens, mipmap bloom, nightfall grade,
 * exposure, AgX, edge chromatic aberration, grain, vignette, truth desat.
 * Renderer tonemapping stays off so values above 1 reach the bloom threshold.
 */
export function OrreryPost(props: OrreryPostProps) {
  const gl = useThree((state) => state.gl);
  const offset = useMemo(() => new Vector2(props.chromaticOffset, props.chromaticOffset), [props.chromaticOffset]);

  useEffect(() => {
    const previous = gl.toneMapping;
    gl.toneMapping = NoToneMapping;
    return () => {
      gl.toneMapping = previous;
    };
  }, [gl]);

  return (
    <EffectComposer enableNormalPass={false} multisampling={0} frameBufferType={HalfFloatType}>
      <N8AO
        halfRes
        quality="performance"
        aoSamples={8}
        denoiseSamples={4}
        aoRadius={props.aoRadius}
        intensity={props.aoIntensity}
        distanceFalloff={1}
        color={props.aoColor}
      />
      {props.children}
      <Bloom
        luminanceThreshold={props.bloomLuminanceThreshold}
        luminanceSmoothing={props.bloomLuminanceSmoothing}
        intensity={props.bloomIntensity}
        mipmapBlur
        radius={props.bloomRadius}
        resolutionScale={props.bloomResolutionScale}
      />
      <NightfallGrade
        mix={props.nightfallMix}
        white={props.nightfallWhite}
        shadow={props.nightfallShadow}
        lift={props.nightfallLift}
        dim={props.nightfallDim}
      />
      <ExposureGrade exposure={props.exposure} />
      <ToneMapping mode={ToneMappingMode.AGX} />
      <ChromaticAberration
        offset={offset}
        radialModulation
        modulationOffset={props.chromaticModulation}
      />
      <Noise blendFunction={BlendFunction.SOFT_LIGHT} opacity={props.grainOpacity} />
      <Vignette offset={props.vignetteOffset} darkness={props.vignetteDarkness} />
      <TruthGrade />
    </EffectComposer>
  );
}
