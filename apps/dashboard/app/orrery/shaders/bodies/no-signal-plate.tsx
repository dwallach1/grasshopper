'use client';

/* eslint-disable react-hooks/immutability -- three.js uniforms are mutable GPU state. */

import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, DataTexture, LinearFilter, Mesh, RGBAFormat, UnsignedByteType } from 'three';
import { useFrame } from '@react-three/fiber';

import { rasterizeLabel } from '../glyph-raster';
import { applyNoSignalColors, createNoSignalMaterial } from '../materials/no-signal';
import { useReducedMotion } from '../reduced-motion';

export interface NoSignalPlateProps {
  /** Badge text. Pass "NO SIGNAL" for a missing value. Empty draws the hatch only. */
  label: string;
  font: string;
  voidColor: string;
  inkColor: string;
  /** Hatch angle in radians. The bible uses π/4. */
  angle: number;
  /** UV spacing of the hatch. */
  spacing: number;
  /** Static grain amount. Frozen when reduced motion is on. */
  noise: number;
  width: number;
  height: number;
  reducedMotion: boolean;
}

function blankTexture(): DataTexture {
  const texture = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Hatched void for a missing stored value. One draw.
 * The hatch angle, spacing, colors, and label all come from props.
 */
export function NoSignalPlate({
  label,
  font,
  voidColor,
  inkColor,
  angle,
  spacing,
  noise,
  width,
  height,
  reducedMotion,
}: NoSignalPlateProps) {
  const reduced = useReducedMotion(reducedMotion);
  const placeholder = useMemo(() => blankTexture(), []);
  const handles = useMemo(() => createNoSignalMaterial(placeholder), [placeholder]);
  const mesh = useRef<Mesh>(null);

  useEffect(() => {
    const raster = label.trim().length === 0 ? null : rasterizeLabel(label, font, 512, 128, inkColor);
    const texture = raster ? new CanvasTexture(raster.canvas) : placeholder;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    handles.label.value = texture;
    return () => {
      if (texture !== placeholder) texture.dispose();
    };
  }, [font, handles.label, inkColor, label, placeholder]);

  useEffect(() => () => {
    handles.material.dispose();
    placeholder.dispose();
  }, [handles.material, placeholder]);

  useFrame(({ clock }) => {
    const colorsOk = applyNoSignalColors(handles, voidColor, inkColor);
    handles.angle.value = angle;
    handles.spacing.value = spacing;
    handles.noise.value = noise;
    handles.time.value = reduced ? 0 : clock.elapsedTime * 8;
    handles.reduced.value = reduced ? 1 : 0;
    if (mesh.current) mesh.current.visible = colorsOk;
  });

  return (
    <mesh ref={mesh}>
      <planeGeometry args={[width, height]} />
      <primitive object={handles.material} attach="material" />
    </mesh>
  );
}
