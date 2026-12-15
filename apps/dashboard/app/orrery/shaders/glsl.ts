/** Shared GLSL snippets. WebGL2 compiles these as GLSL 1. The TSL path does not use them. */

export const CURL_NOISE = /* glsl */ `
float orreryHash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float orreryValueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(orreryHash13(i), orreryHash13(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(orreryHash13(i + vec3(0.0, 1.0, 0.0)), orreryHash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(orreryHash13(i + vec3(0.0, 0.0, 1.0)), orreryHash13(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(orreryHash13(i + vec3(0.0, 1.0, 1.0)), orreryHash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );
}

vec3 orreryCurl(vec3 p) {
  float e = 0.16;
  vec3 p2 = p + vec3(17.2, 9.1, 3.7);
  vec3 g1 = vec3(
    orreryValueNoise(p + vec3(e, 0.0, 0.0)) - orreryValueNoise(p - vec3(e, 0.0, 0.0)),
    orreryValueNoise(p + vec3(0.0, e, 0.0)) - orreryValueNoise(p - vec3(0.0, e, 0.0)),
    orreryValueNoise(p + vec3(0.0, 0.0, e)) - orreryValueNoise(p - vec3(0.0, 0.0, e))
  );
  vec3 g2 = vec3(
    orreryValueNoise(p2 + vec3(e, 0.0, 0.0)) - orreryValueNoise(p2 - vec3(e, 0.0, 0.0)),
    orreryValueNoise(p2 + vec3(0.0, e, 0.0)) - orreryValueNoise(p2 - vec3(0.0, e, 0.0)),
    orreryValueNoise(p2 + vec3(0.0, 0.0, e)) - orreryValueNoise(p2 - vec3(0.0, 0.0, e))
  );
  return vec3(g1.y - g2.z, g1.z - g2.x, g1.x - g2.y);
}
`;

export const MESH_VERTEX = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vLocal = position;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vView = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const TRUTH_MIX = /* glsl */ `
vec3 orreryTruth(vec3 color, float amount) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  return mix(color, vec3(luma), clamp(amount, 0.0, 1.0));
}
`;

export const POINT_VERTEX = /* glsl */ `
attribute vec2 simUv;
uniform sampler2D positionMap;
uniform float uSize;
uniform float uAttenuation;
varying float vDepth;
void main() {
  vec3 p = texture2D(positionMap, simUv).xyz;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (uAttenuation / max(-mv.z, 0.15));
  vDepth = -mv.z;
}
`;

export const POINT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uEmissive;
varying float vDepth;
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float falloff = exp(-dot(pc, pc) * 5.8);
  if (falloff < 0.004) discard;
  vec3 color = uColor * uEmissive * falloff;
  gl_FragColor = vec4(color, falloff);
}
`;

export const FULLSCREEN_VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const NAV_SIM_FRAGMENT = /* glsl */ `
uniform sampler2D positionMap;
uniform sampler2D originMap;
uniform sampler2D goalMap;
uniform float uTime;
uniform float uDt;
uniform float uAssemble;
uniform float uFollow;
uniform float uSpread;
uniform float uDriftSpeed;
${CURL_NOISE}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec3 state = texture2D(positionMap, uv).xyz;
  vec3 origin = texture2D(originMap, uv).xyz;
  vec3 goal = texture2D(goalMap, uv).xyz;
  vec3 curled = origin + orreryCurl(origin * 1.7 + vec3(0.0, uTime * uDriftSpeed, 0.0)) * uSpread;
  vec3 target = mix(curled, goal, clamp(uAssemble, 0.0, 1.0));
  vec3 next = mix(state, target, clamp(uFollow * uDt, 0.0, 1.0));
  gl_FragColor = vec4(next, 1.0);
}
`;

export const NEBULA_SIM_FRAGMENT = /* glsl */ `
uniform sampler2D positionMap;
uniform float uTime;
uniform float uDt;
uniform float uSpeed;
uniform float uFrequency;
uniform float uRadius;
${CURL_NOISE}
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec3 state = texture2D(positionMap, uv).xyz;
  vec3 vel = orreryCurl(state * uFrequency + vec3(0.0, uTime * 0.07, 0.0)) * uSpeed;
  vec3 next = state + vel * uDt;
  float radius = length(next);
  if (radius > uRadius) next *= uRadius / max(radius, 0.0001);
  gl_FragColor = vec4(next, 1.0);
}
`;

export const SEED_FRAGMENT = /* glsl */ `
uniform sampler2D sourceMap;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  gl_FragColor = texture2D(sourceMap, uv);
}
`;
