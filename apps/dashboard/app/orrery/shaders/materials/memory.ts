import { AdditiveBlending, NormalBlending, ShaderMaterial } from 'three';

const MEMORY_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute float aBright;
attribute float aHollow;
attribute float aMissing;
uniform float uSize;
uniform float uAttenuation;
varying vec3 vColor;
varying float vBright;
varying float vHollow;
varying float vMissing;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  float size = aMissing > 0.5 ? uSize * 1.35 : uSize * clamp(aBright, 0.15, 4.0);
  gl_PointSize = size * (uAttenuation / max(-view.z, 0.15));
  vColor = aColor;
  vBright = aBright;
  vHollow = aHollow;
  vMissing = aMissing;
}
`;

const MEMORY_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vBright;
varying float vHollow;
varying float vMissing;
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float radius = length(pc);
  if (radius > 1.0) discard;
  if (vMissing > 0.5) {
    float stripe = smoothstep(0.42, 0.58, fract((pc.x + pc.y) * 6.0));
    float mask = exp(-radius * radius * 3.2);
    gl_FragColor = vec4(vColor * mask, stripe * mask * 0.72);
    return;
  }
  float glow = exp(-radius * radius * 6.5);
  float ring = exp(-pow(radius - 0.55, 2.0) * 48.0);
  float alpha = mix(glow, ring * 0.9, clamp(vHollow, 0.0, 1.0));
  gl_FragColor = vec4(vColor * vBright * alpha, alpha);
}
`;

export function createMemoryMaterial(size: number, attenuation: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uSize: { value: size },
      uAttenuation: { value: attenuation },
    },
    vertexShader: MEMORY_VERTEX,
    fragmentShader: MEMORY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
  });
}

export function createAdditiveMemoryMaterial(size: number, attenuation: number): ShaderMaterial {
  const material = createMemoryMaterial(size, attenuation);
  material.blending = AdditiveBlending;
  return material;
}
