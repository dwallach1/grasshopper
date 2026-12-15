/**
 * Raw WebGL2 renderer for the Waterline. No three.js, no scene graph.
 * It owns one program, one fullscreen triangle and a handful of uniforms.
 * The caller decides when to draw; this file never starts a loop of its own.
 */
import type { Temperature, WaterlineLayout, WaterlineSlot } from './layout';
import { FRAGMENT_SOURCE, VERTEX_SOURCE } from './shader';

export type Ripple = {
  /** x in CSS px inside the Waterline box. */
  readonly x: number;
  /** Renderer clock (seconds) when the ring starts. */
  readonly born: number;
  /** +1 for a win, −1 for a loss. */
  readonly sign: number;
  /** Final radius in CSS px, ∝ |realized P/L| by the caller. */
  readonly size: number;
};

export type WaterlineFrame = {
  readonly time: number;
  /** 0 = still; 1 = the sub-1% tip breathes. */
  readonly breath: number;
  /** 0 home → 1 full Tide. Lifts the line toward the top. */
  readonly tide: number;
};

const NONE = -1e4;
const TEMPERATURE_CODE = {
  lumen: 0,
  neutral: 1,
  ember: 2,
  'ember-hot': 3,
  signal: 4,
  none: 5,
} satisfies Record<Temperature, number>;
const STAGE_CODE = { none: 0, cost: 1, trail: 2, half_sold: 3 } as const;

function flagsOf(slot: WaterlineSlot): number {
  let flags = 0;
  if (slot.gateDays !== null) flags |= 1;
  if (slot.earningsSeat) flags |= 2;
  if (slot.lockedProfit) flags |= 4;
  if (slot.clamped) flags |= 8;
  if (slot.breathes) flags |= 16;
  return flags;
}

export type StrandUniforms = { a: Float32Array<ArrayBuffer>; b: Float32Array<ArrayBuffer> };

export function strandUniforms(model: WaterlineLayout): StrandUniforms {
  const a = new Float32Array(64);
  const b = new Float32Array(64);
  model.slots.forEach((slot, index) => {
    const i = index * 4;
    a[i] = slot.x;
    a[i + 1] = slot.tip;
    a[i + 2] = slot.core;
    a[i + 3] = TEMPERATURE_CODE[slot.temperature];
    b[i] = slot.prev ?? NONE;
    b[i + 1] = slot.cost ?? NONE;
    b[i + 2] = flagsOf(slot);
    b[i + 3] = slot.stage === null ? -1 : STAGE_CODE[slot.stage];
  });
  return { a, b };
}

export type WaterlineGl = {
  readonly p3: boolean;
  setModel(model: WaterlineLayout): void;
  setRipples(ripples: readonly Ripple[]): void;
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  draw(frame: WaterlineFrame): number;
  destroy(): void;
};

function compile(gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader | null {
  const shader = gl.createShader(kind);
  if (shader === null) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true) {
    console.warn('waterline shader', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function wantsP3(): boolean {
  return globalThis.matchMedia?.('(color-gamut: p3)').matches === true;
}

/** Returns null when WebGL2 is missing or the program does not link: the caller falls back to 2D. */
export function createWaterlineGl(canvas: HTMLCanvasElement): WaterlineGl | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  });
  if (gl === null) return null;
  let p3 = false;
  if (wantsP3() && 'drawingBufferColorSpace' in gl) {
    try {
      gl.drawingBufferColorSpace = 'display-p3';
      p3 = gl.drawingBufferColorSpace === 'display-p3';
    } catch {
      p3 = false;
    }
  }
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SOURCE);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE);
  if (vs === null || fs === null) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    console.warn('waterline link', gl.getProgramInfoLog(program));
    return null;
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  const vao = gl.createVertexArray();
  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    res: at('u_res'),
    dpr: at('u_dpr'),
    time: at('u_time'),
    line: at('u_line'),
    pitch: at('u_pitch'),
    p3: at('u_p3'),
    breath: at('u_breath'),
    scene: at('u_scene'),
    n: at('u_n'),
    rn: at('u_rn'),
    a: at('u_a'),
    b: at('u_b'),
    r: at('u_r'),
  };
  let model: WaterlineLayout | null = null;
  let uniforms: StrandUniforms = { a: new Float32Array(64), b: new Float32Array(64) };
  let ripples = new Float32Array(128);
  let rippleCount = 0;
  let dpr = 1;

  return {
    p3,
    setModel(next) {
      model = next;
      uniforms = strandUniforms(next);
    },
    setRipples(list) {
      const kept = list.slice(-32);
      ripples = new Float32Array(128);
      kept.forEach((ripple, index) => {
        ripples.set([ripple.x, ripple.born, ripple.sign, ripple.size], index * 4);
      });
      rippleCount = kept.length;
    },
    resize(cssWidth, cssHeight, nextDpr) {
      dpr = nextDpr;
      const width = Math.max(1, Math.round(cssWidth * dpr));
      const height = Math.max(1, Math.round(cssHeight * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    },
    draw(frame) {
      const started = performance.now();
      if (model === null || gl.isContextLost()) return 0;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      const line = model.lineY - frame.tide * model.lineY * 0.6;
      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform1f(u.dpr, dpr);
      gl.uniform1f(u.time, frame.time);
      gl.uniform1f(u.line, line);
      gl.uniform1f(u.pitch, model.pitch);
      gl.uniform1f(u.p3, p3 ? 1 : 0);
      gl.uniform1f(u.breath, frame.breath);
      gl.uniform1f(u.scene, model.sceneHeight);
      gl.uniform1i(u.n, model.slots.length);
      gl.uniform1i(u.rn, rippleCount);
      gl.uniform4fv(u.a, uniforms.a);
      gl.uniform4fv(u.b, uniforms.b);
      gl.uniform4fv(u.r, ripples);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return performance.now() - started;
    },
    destroy() {
      gl.deleteProgram(program);
      gl.deleteVertexArray(vao);
    },
  };
}
