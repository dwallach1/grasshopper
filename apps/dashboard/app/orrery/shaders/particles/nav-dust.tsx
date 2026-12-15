'use client';

/* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- three.js uniforms are mutable GPU state. */

import { useEffect, useRef, useState } from 'react';
import { CanvasTexture, Points, BufferAttribute, BufferGeometry, LinearFilter } from 'three';
import { useFrame, useThree } from '@react-three/fiber';

import { NoSignalPlate } from '../bodies/no-signal-plate';
import { NAV_SIM_FRAGMENT } from '../glsl';
import { rasterizeLabel } from '../glyph-raster';
import { sampleGlyphPoints } from '../glyph-sample';
import { applyPointColor, createPointFieldMaterial, type PointFieldHandles } from '../materials/points';
import { createPingPong, floatField, simUvAttribute, writeVec3, type PingPong } from '../ping-pong';
import { useReducedMotion } from '../reduced-motion';
import { fitParticleGrid, mulberry32, particleCeiling } from '../signals';
import { ORRERY_BUDGET } from '../tokens';

export interface NavDustProps {
  /** Already formatted NAV. The component does not look up a balance. */
  label: string;
  font: string;
  /** Ink color for the formed glyphs and the reduced-motion plate. */
  textColor: string;
  /** 0 is drifting dust. 1 sits on the glyphs. */
  assemble: number;
  particleCount: number;
  /** Particle color. Often the same as `textColor`. */
  color: string;
  emissive: number;
  pointSize: number;
  /** Perspective scale. Lower keeps the dust fine instead of a blob. */
  attenuation: number;
  /** World width and height of the formed word. */
  width: number;
  height: number;
  /** How far dust wanders before it is gathered. */
  spread: number;
  /** How quickly the field follows `assemble`, per second. */
  follow: number;
  driftSpeed: number;
  seed: number;
  /** Luma at or above this counts as ink. */
  inkThreshold: number;
  reducedMotion: boolean;
  missingVoid: string;
  missingInk: string;
  missingLabel: string;
  hatchAngle: number;
  hatchSpacing: number;
  noise: number;
}

interface DustSim {
  points: Points;
  ping: PingPong;
  handles: PointFieldHandles;
}

/**
 * First Light on WebGL2: an FBO ping-pong gathers dust onto a raster of `label`.
 * One particle draw plus one simulation draw. Reduced motion shows the formed
 * word as a plate and spawns no particles. WebGPU gather lives in `WebGpuDustMount`.
 */
export function NavDust(props: NavDustProps) {
  const reduced = useReducedMotion(props.reducedMotion);
  const gl = useThree((state) => state.gl);
  const [sim, setSim] = useState<DustSim | null>(null);
  const [missing, setMissing] = useState(false);
  const [plate, setPlate] = useState<CanvasTexture | null>(null);
  const clock = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const raster = rasterizeLabel(props.label, props.font, 1024, 256, props.textColor);
    if (!raster) {
      setMissing(true);
      setSim(null);
      setPlate(null);
      return;
    }
    if (reduced) {
      const texture = new CanvasTexture(raster.canvas);
      texture.minFilter = LinearFilter;
      texture.magFilter = LinearFilter;
      texture.needsUpdate = true;
      setPlate(texture);
      setSim(null);
      setMissing(false);
      return () => {
        texture.dispose();
      };
    }

    const cap = particleCeiling('webgl2', Math.min(props.particleCount, ORRERY_BUDGET.particlesWebgl2));
    const grid = fitParticleGrid(props.particleCount, cap, ORRERY_BUDGET.textureEdge);
    const sample = sampleGlyphPoints(
      { width: raster.width, height: raster.height, luma: raster.luma },
      grid.count,
      props.width,
      props.height,
      props.seed,
      props.inkThreshold,
    );
    if (sample.inkHits === 0 || grid.count === 0) {
      setMissing(true);
      setSim(null);
      setPlate(null);
      return;
    }

    const random = mulberry32(props.seed);
    const origin = floatField(grid.width, grid.height, (data) => {
      for (let i = 0; i < grid.count; i += 1) {
        writeVec3(
          data,
          i,
          (random() - 0.5) * props.spread,
          (random() - 0.5) * props.spread,
          (random() - 0.5) * props.spread * 0.2,
        );
      }
    });
    const goal = floatField(grid.width, grid.height, (data) => {
      for (let i = 0; i < grid.count; i += 1) {
        writeVec3(data, i, sample.positions[i * 3] ?? 0, sample.positions[i * 3 + 1] ?? 0, 0);
      }
    });
    const ping = createPingPong(grid.width, grid.height, NAV_SIM_FRAGMENT, {
      positionMap: { value: origin },
      originMap: { value: origin },
      goalMap: { value: goal },
      uTime: { value: 0 },
      uDt: { value: 0 },
      uAssemble: { value: props.assemble },
      uFollow: { value: props.follow },
      uSpread: { value: props.spread },
      uDriftSpeed: { value: props.driftSpeed },
    });
    ping.seed(gl, origin);
    const handles = createPointFieldMaterial(ping.texture(), true);
    const colored = applyPointColor(handles, props.color, props.emissive, props.pointSize);
    const geometry = new BufferGeometry();
    geometry.setAttribute('simUv', new BufferAttribute(simUvAttribute(grid.width, grid.height), 2));
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(grid.count * 3), 3));
    const points = new Points(geometry, handles.material);
    points.frustumCulled = false;
    points.visible = colored;
    if (!cancelled) {
      setSim({ points, ping, handles });
      setMissing(false);
      setPlate(null);
    }
    return () => {
      cancelled = true;
      ping.dispose();
      origin.dispose();
      goal.dispose();
      handles.material.dispose();
      geometry.dispose();
    };
  }, [
    gl,
    props.color,
    props.driftSpeed,
    props.emissive,
    props.follow,
    props.font,
    props.height,
    props.inkThreshold,
    props.label,
    props.particleCount,
    props.pointSize,
    props.seed,
    props.spread,
    props.textColor,
    props.width,
    reduced,
  ]);

  useFrame(({ clock: frameClock }) => {
    const current = sim;
    if (!current) return;
    const time = reduced ? 0 : frameClock.elapsedTime;
    const dt = clock.current === 0 ? 0 : Math.min(0.05, Math.max(0, time - clock.current));
    clock.current = time;
    const uniforms = current.ping.material.uniforms;
    const uTime = uniforms.uTime;
    const uDt = uniforms.uDt;
    const uAssemble = uniforms.uAssemble;
    const uFollow = uniforms.uFollow;
    const uSpread = uniforms.uSpread;
    const uDrift = uniforms.uDriftSpeed;
    if (uTime) uTime.value = time;
    if (uDt) uDt.value = dt;
    if (uAssemble) uAssemble.value = props.assemble;
    if (uFollow) uFollow.value = props.follow;
    if (uSpread) uSpread.value = props.spread;
    if (uDrift) uDrift.value = props.driftSpeed;
    if (!reduced) current.ping.step(gl);
    current.handles.positionMap.value = current.ping.texture();
    current.points.visible = applyPointColor(current.handles, props.color, props.emissive, props.pointSize);
    current.handles.attenuation.value = props.attenuation;
  });

  if (missing) {
    return (
      <NoSignalPlate
        label={props.missingLabel}
        font={props.font}
        voidColor={props.missingVoid}
        inkColor={props.missingInk}
        angle={props.hatchAngle}
        spacing={props.hatchSpacing}
        noise={props.noise}
        width={props.width}
        height={props.height}
        reducedMotion={props.reducedMotion}
      />
    );
  }
  if (plate) {
    return (
      <mesh>
        <planeGeometry args={[props.width, props.height]} />
        <meshBasicMaterial map={plate} transparent toneMapped={false} />
      </mesh>
    );
  }
  if (!sim) return null;
  return <primitive object={sim.points} />;
}
