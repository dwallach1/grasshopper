'use client';

import { MeshTransmissionMaterial, Text } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, TorusGeometry } from 'three';

import type { OrreryWorld } from '../../../lib/orrery';

import { PALETTE } from './palette';

/** Three glass stars. Transmission is only here, not on every lot. */
export function StarRig({ world, visible, showNames }: { world: OrreryWorld; visible: boolean; showNames: boolean }) {
  return (
    <group visible={visible}>
      {world.systems.map((system) => (
        <group key={system.slug} position={[system.origin.x, system.origin.y, system.origin.z]}>
          <GlassStar color={system.star} />
          <mesh scale={3.1}>
            <sphereGeometry args={[0.18, 32, 24]} />
            <meshBasicMaterial
              color={system.star}
              transparent
              opacity={0.11}
              depthWrite={false}
              blending={AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <pointLight color={system.star} intensity={8} distance={5.5} decay={2} />
          {showNames ? (
            <Text
              position={[0, 0.78, 0]}
              fontSize={0.11}
              color={PALETTE.dust}
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.32}
            >
              {system.name}
            </Text>
          ) : null}
          <DeployArc ratio={system.deployed.state === 'stored' ? system.deployed.value : null} />
        </group>
      ))}
    </group>
  );
}

function GlassStar({ color }: { color: string }) {
  return (
    <mesh>
      <sphereGeometry args={[0.18, 64, 48]} />
      <MeshTransmissionMaterial
        color={color}
        samples={6}
        resolution={256}
        transmission={1}
        roughness={0.07}
        thickness={0.85}
        chromaticAberration={0.08}
        anisotropy={0.25}
        distortion={0.05}
        temporalDistortion={0.04}
        attenuationColor={color}
        attenuationDistance={0.35}
        backside={false}
      />
    </mesh>
  );
}

function DeployArc({ ratio }: { ratio: number | null }) {
  const geometry = useMemo(() => {
    if (ratio === null || !(ratio > 0)) return null;
    const arc = Math.min(Math.max(ratio, 0), 1) * Math.PI * 2;
    return new TorusGeometry(0.7, 0.0032, 16, 160, arc);
  }, [ratio]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} rotation={[Math.PI / 2, 0, -Math.PI / 2]}>
      <meshStandardMaterial
        color={PALETTE.ion}
        emissive={PALETTE.ion}
        emissiveIntensity={2.6}
        toneMapped={false}
        roughness={0.2}
        metalness={0.35}
      />
    </mesh>
  );
}
