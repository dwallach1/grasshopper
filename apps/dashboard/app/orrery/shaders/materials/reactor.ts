import { Color, ShaderMaterial } from 'three';

import { parseHexColor } from '../color';
import { ORRERY_BUDGET } from '../tokens';

const REACTOR_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const REACTOR_FRAGMENT = /* glsl */ `
uniform float uDeployed;
uniform float uDeployedKnown;
uniform float uTargetLow;
uniform float uTargetHigh;
uniform float uNoGo;
uniform float uSockets;
uniform float uSocketsFilled;
uniform float uGoldSockets;
uniform float uGoldFilled;
uniform float uRisk;
uniform float uRiskKnown;
uniform vec3 uTrack;
uniform vec3 uDeployedColor;
uniform vec3 uTargetColor;
uniform vec3 uNoGoColor;
uniform vec3 uGold;
uniform vec3 uSocket;
uniform vec3 uVoid;
uniform vec3 uInk;
varying vec2 vUv;

const float PI = 3.14159265;
const float SOCKET_CAP = ${ORRERY_BUDGET.reactorSockets}.0;
const float GOLD_CAP = ${ORRERY_BUDGET.reactorGoldSockets}.0;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float radius = length(p);
  float turn = fract(atan(p.x, p.y) / (2.0 * PI));
  float track = smoothstep(0.018, 0.0, abs(radius - 0.72) - 0.016);
  vec3 color = uVoid;
  color = mix(color, uTrack, track * 0.45);

  float band = track * step(uTargetLow, turn) * step(turn, uTargetHigh);
  color = mix(color, uTargetColor, band * 0.9);

  float nogo = track * step(uNoGo, turn);
  float hatch = step(0.55, fract((p.x + p.y) * 16.0));
  color = mix(color, mix(uNoGoColor, uVoid, hatch), nogo * 0.95);

  if (uDeployedKnown > 0.5) {
    float deployed = track * step(turn, clamp(uDeployed, 0.0, 1.0));
    color = mix(color, uDeployedColor, deployed);
  } else {
    float missing = smoothstep(0.02, 0.0, abs(radius - 0.72) - 0.04);
    float slash = step(0.5, fract((p.x - p.y) * 14.0));
    color = mix(color, mix(uVoid, uInk, slash), missing);
  }

  float socketCount = min(uSockets, SOCKET_CAP);
  for (int i = 0; i < ${ORRERY_BUDGET.reactorSockets}; i++) {
    if (float(i) >= socketCount) break;
    float a = (float(i) + 0.5) / max(socketCount, 1.0) * 2.0 * PI;
    vec2 center = vec2(sin(a), cos(a)) * 0.5;
    float dotRadius = length(p - center);
    float lit = step(float(i) + 0.5, uSocketsFilled);
    float mark = smoothstep(0.05, 0.02, dotRadius);
    color = mix(color, mix(uSocket, uDeployedColor, lit), mark);
  }

  float goldCount = min(uGoldSockets, GOLD_CAP);
  for (int i = 0; i < ${ORRERY_BUDGET.reactorGoldSockets}; i++) {
    if (float(i) >= goldCount) break;
    float a = (float(i) + 0.5) / max(goldCount, 1.0) * 2.0 * PI + 0.4;
    vec2 center = vec2(sin(a), cos(a)) * 0.3;
    float mark = smoothstep(0.045, 0.018, length(p - center));
    float lit = step(float(i) + 0.5, uGoldFilled);
    color = mix(color, mix(uGold * 0.35, uGold, lit), mark);
  }

  if (uRiskKnown > 0.5) {
    float riskTurn = clamp(uRisk, 0.0, 1.0);
    float riskArc = smoothstep(0.012, 0.0, abs(radius - 0.6) - 0.008) * step(turn, riskTurn);
    color = mix(color, uNoGoColor, riskArc);
  }

  gl_FragColor = vec4(color, 1.0);
}
`;

export interface ReactorHandles {
  material: ShaderMaterial;
  deployed: { value: number };
  deployedKnown: { value: number };
  targetLow: { value: number };
  targetHigh: { value: number };
  noGo: { value: number };
  sockets: { value: number };
  socketsFilled: { value: number };
  goldSockets: { value: number };
  goldFilled: { value: number };
  risk: { value: number };
  riskKnown: { value: number };
  track: Color;
  deployedColor: Color;
  targetColor: Color;
  noGoColor: Color;
  gold: Color;
  socket: Color;
  voidColor: Color;
  ink: Color;
}

export function createReactorMaterial(): ReactorHandles {
  const handles: ReactorHandles = {
    material: new ShaderMaterial(),
    deployed: { value: 0 },
    deployedKnown: { value: 0 },
    targetLow: { value: 0 },
    targetHigh: { value: 0 },
    noGo: { value: 1 },
    sockets: { value: 0 },
    socketsFilled: { value: 0 },
    goldSockets: { value: 0 },
    goldFilled: { value: 0 },
    risk: { value: 0 },
    riskKnown: { value: 0 },
    track: new Color(),
    deployedColor: new Color(),
    targetColor: new Color(),
    noGoColor: new Color(),
    gold: new Color(),
    socket: new Color(),
    voidColor: new Color(),
    ink: new Color(),
  };
  handles.material = new ShaderMaterial({
    uniforms: {
      uDeployed: handles.deployed,
      uDeployedKnown: handles.deployedKnown,
      uTargetLow: handles.targetLow,
      uTargetHigh: handles.targetHigh,
      uNoGo: handles.noGo,
      uSockets: handles.sockets,
      uSocketsFilled: handles.socketsFilled,
      uGoldSockets: handles.goldSockets,
      uGoldFilled: handles.goldFilled,
      uRisk: handles.risk,
      uRiskKnown: handles.riskKnown,
      uTrack: { value: handles.track },
      uDeployedColor: { value: handles.deployedColor },
      uTargetColor: { value: handles.targetColor },
      uNoGoColor: { value: handles.noGoColor },
      uGold: { value: handles.gold },
      uSocket: { value: handles.socket },
      uVoid: { value: handles.voidColor },
      uInk: { value: handles.ink },
    },
    vertexShader: REACTOR_VERTEX,
    fragmentShader: REACTOR_FRAGMENT,
  });
  return handles;
}

export function applyReactorColors(handles: ReactorHandles, hexes: readonly string[]): boolean {
  const slots = [
    handles.track,
    handles.deployedColor,
    handles.targetColor,
    handles.noGoColor,
    handles.gold,
    handles.socket,
    handles.voidColor,
    handles.ink,
  ];
  if (hexes.length !== slots.length) return false;
  for (let i = 0; i < slots.length; i += 1) {
    const color = slots[i];
    const hex = hexes[i];
    if (color === undefined || hex === undefined || !parseHexColor(hex, color)) return false;
  }
  return true;
}
