'use client';

import { MeshTransmissionMaterial } from '@react-three/drei';

import { useReducedMotion } from '../reduced-motion';

export interface GlassBodyProps {
  color: string;
  attenuationColor: string;
  attenuationDistance: number;
  transmission: number;
  thickness: number;
  roughness: number;
  ior: number;
  chromaticAberration: number;
  anisotropy: number;
  distortion: number;
  distortionScale: number;
  temporalDistortion: number;
  /** Transmission buffer edge. Keep at or under 512 on phone. */
  resolution: number;
  samples: number;
  backside: boolean;
  radius: number;
  reducedMotion: boolean;
}

/**
 * Glass body. drei's transmission material refracts the scene behind it.
 * Every optical parameter is a prop. Reduced motion freezes the distortion.
 */
export function GlassBody(props: GlassBodyProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  return (
    <mesh>
      <sphereGeometry args={[props.radius, 64, 48]} />
      <MeshTransmissionMaterial
        color={props.color}
        attenuationColor={props.attenuationColor}
        attenuationDistance={props.attenuationDistance}
        transmission={props.transmission}
        thickness={props.thickness}
        roughness={props.roughness}
        ior={props.ior}
        chromaticAberration={props.chromaticAberration}
        anisotropy={props.anisotropy}
        distortion={reduced ? 0 : props.distortion}
        distortionScale={props.distortionScale}
        temporalDistortion={reduced ? 0 : props.temporalDistortion}
        resolution={props.resolution}
        samples={props.samples}
        backside={props.backside}
      />
    </mesh>
  );
}
