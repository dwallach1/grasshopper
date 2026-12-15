import { AdditiveBlending, Color, NormalBlending, ShaderMaterial, Texture } from 'three';

import { parseHexColor } from '../color';
import { POINT_FRAGMENT, POINT_VERTEX } from '../glsl';

export interface PointFieldHandles {
  material: ShaderMaterial;
  color: Color;
  emissive: { value: number };
  size: { value: number };
  attenuation: { value: number };
  positionMap: { value: Texture };
}

export function createPointFieldMaterial(positionMap: Texture, additive: boolean): PointFieldHandles {
  const color = new Color();
  const emissive = { value: 1 };
  const size = { value: 6 };
  const attenuation = { value: 140 };
  const map = { value: positionMap };
  const material = new ShaderMaterial({
    uniforms: {
      positionMap: map,
      uColor: { value: color },
      uEmissive: emissive,
      uSize: size,
      uAttenuation: attenuation,
    },
    vertexShader: POINT_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
  return { material, color, emissive, size, attenuation, positionMap: map };
}

export function applyPointColor(handles: PointFieldHandles, hex: string, emissive: number, size: number): boolean {
  if (!parseHexColor(hex, handles.color)) return false;
  handles.emissive.value = Number.isFinite(emissive) ? emissive : 0;
  handles.size.value = Number.isFinite(size) ? size : 1;
  return true;
}
