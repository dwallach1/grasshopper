'use client';

import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, ChromaticAberration, DepthOfField, EffectComposer, N8AO, Noise, SMAA, Vignette } from '@react-three/postprocessing';
import { useMemo } from 'react';
import { Vector2 } from 'three';

import type { RenderTier } from '../../../lib/orrery';

/**
 * Studio grade. Lightformers stand in for an HDR. AgX, a soft bloom, and a
 * little grain are the picture. The heavy passes drop when the phone regresses.
 */
export function Studio() {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={0.9}>
      <Lightformer form="rect" intensity={4} position={[0, 6, 1]} scale={[16, 7, 1]} color="#f7f8fc" />
      <Lightformer form="rect" intensity={1.6} position={[-7, 2, 5]} scale={[6, 2.4, 1]} color="#5CE1E6" />
      <Lightformer form="rect" intensity={1.1} position={[6, 1, 4]} scale={[5, 2, 1]} color="#B18CFF" />
      <Lightformer form="circle" intensity={0.85} position={[1, -2, -6]} scale={[7, 7, 1]} color="#FFB547" />
    </Environment>
  );
}

export function Grade({ tier, enabled }: { tier: RenderTier; enabled: boolean }) {
  const offset = useMemo(() => new Vector2(0.00028, 0.00042), []);
  if (!enabled) return null;
  const lean = tier === 'low';
  return (
    <EffectStack lean={lean} offset={offset} />
  );
}

function EffectStack({ lean, offset }: { lean: boolean; offset: Vector2 }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={!lean}>
      {lean ? null : (
        <N8AO halfRes quality="performance" aoRadius={0.35} intensity={0.7} distanceFalloff={0.55} color="#05060a" />
      )}
      <Bloom
        luminanceThreshold={0.9}
        mipmapBlur
        intensity={0.32}
        radius={0.55}
        levels={7}
        resolutionScale={0.5}
      />
      {lean ? null : (
        <DepthOfField
          worldFocusDistance={8}
          worldFocusRange={14}
          bokehScale={1.6}
          resolutionScale={0.5}
        />
      )}
      <ChromaticAberration offset={offset} radialModulation modulationOffset={0.55} />
      <Noise opacity={0.012} />
      <Vignette eskil={false} offset={0.22} darkness={0.68} />
      <SMAA />
    </EffectComposer>
  );
}
