import { Color, ShaderMaterial, Texture } from 'three';

import { parseHexColor } from '../color';

const NO_SIGNAL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const NO_SIGNAL_FRAGMENT = /* glsl */ `
uniform vec3 uVoid;
uniform vec3 uInk;
uniform float uAngle;
uniform float uSpacing;
uniform float uNoise;
uniform float uTime;
uniform float uReduced;
uniform sampler2D uLabel;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  float c = cos(uAngle);
  float s = sin(uAngle);
  float diagonal = p.x * c + p.y * s;
  float stripe = abs(fract(diagonal / max(uSpacing, 0.0001)) - 0.5);
  float hatch = smoothstep(0.18, 0.05, stripe);
  vec3 color = mix(uVoid, uInk, hatch);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453);
  color += (grain - 0.5) * uNoise * (1.0 - uReduced);
  vec4 word = texture2D(uLabel, vUv);
  color = mix(color, word.rgb, word.a);
  gl_FragColor = vec4(color, 1.0);
}
`;

export interface NoSignalHandles {
  material: ShaderMaterial;
  voidColor: Color;
  ink: Color;
  angle: { value: number };
  spacing: { value: number };
  noise: { value: number };
  time: { value: number };
  reduced: { value: number };
  label: { value: Texture };
}

export function createNoSignalMaterial(label: Texture): NoSignalHandles {
  const handles: NoSignalHandles = {
    material: new ShaderMaterial(),
    voidColor: new Color(),
    ink: new Color(),
    angle: { value: Math.PI / 4 },
    spacing: { value: 0.08 },
    noise: { value: 0.08 },
    time: { value: 0 },
    reduced: { value: 0 },
    label: { value: label },
  };
  handles.material = new ShaderMaterial({
    uniforms: {
      uVoid: { value: handles.voidColor },
      uInk: { value: handles.ink },
      uAngle: handles.angle,
      uSpacing: handles.spacing,
      uNoise: handles.noise,
      uTime: handles.time,
      uReduced: handles.reduced,
      uLabel: handles.label,
    },
    vertexShader: NO_SIGNAL_VERTEX,
    fragmentShader: NO_SIGNAL_FRAGMENT,
  });
  return handles;
}

export function applyNoSignalColors(handles: NoSignalHandles, voidHex: string, inkHex: string): boolean {
  return parseHexColor(voidHex, handles.voidColor) && parseHexColor(inkHex, handles.ink);
}
