import {
  ClampToEdgeWrapping,
  DataTexture,
  FloatType,
  HalfFloatType,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Texture,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

import { FULLSCREEN_VERTEX, SEED_FRAGMENT } from './glsl';

export interface PingPong {
  width: number;
  height: number;
  material: ShaderMaterial;
  step: (renderer: WebGLRenderer) => void;
  seed: (renderer: WebGLRenderer, source: Texture) => void;
  texture: () => Texture;
  dispose: () => void;
}

/**
 * WebGL2 position ping-pong. One simulation draw per step, then the display
 * pass samples the latest target. Half-float targets stay inside the texture budget.
 */
export function createPingPong(
  width: number,
  height: number,
  fragment: string,
  uniforms: ShaderMaterial['uniforms'],
): PingPong {
  const targetOptions = {
    wrapS: ClampToEdgeWrapping,
    wrapT: ClampToEdgeWrapping,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    format: RGBAFormat,
    type: HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const targets: [WebGLRenderTarget, WebGLRenderTarget] = [
    new WebGLRenderTarget(width, height, targetOptions),
    new WebGLRenderTarget(width, height, targetOptions),
  ];
  targets[0].texture.colorSpace = NoColorSpace;
  targets[1].texture.colorSpace = NoColorSpace;

  const material = new ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
  });
  material.defines = { resolution: `vec2(${width.toFixed(1)}, ${height.toFixed(1)})` };

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  const seedMaterial = new ShaderMaterial({
    uniforms: { sourceMap: { value: targets[0].texture } },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: SEED_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  seedMaterial.defines = { resolution: `vec2(${width.toFixed(1)}, ${height.toFixed(1)})` };

  let index = 0;

  const renderTo = (renderer: WebGLRenderer, target: WebGLRenderTarget, mat: ShaderMaterial) => {
    const previous = renderer.getRenderTarget();
    const xr = renderer.xr.enabled;
    renderer.xr.enabled = false;
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
    renderer.xr.enabled = xr;
    quad.material = material;
  };

  return {
    width,
    height,
    material,
    seed(renderer, source) {
      seedMaterial.uniforms.sourceMap = { value: source };
      renderTo(renderer, targets[0], seedMaterial);
      renderTo(renderer, targets[1], seedMaterial);
      index = 0;
    },
    step(renderer) {
      const position = material.uniforms.positionMap;
      if (position) position.value = targets[index].texture;
      const next = index === 0 ? 1 : 0;
      renderTo(renderer, targets[next], material);
      index = next;
    },
    texture() {
      return targets[index].texture;
    },
    dispose() {
      material.dispose();
      seedMaterial.dispose();
      quad.geometry.dispose();
      targets[0].dispose();
      targets[1].dispose();
    },
  };
}

export function floatField(width: number, height: number, write: (data: Float32Array) => void): DataTexture {
  const data = new Float32Array(width * height * 4);
  write(data);
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.colorSpace = NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function simUvAttribute(width: number, height: number): Float32Array {
  const uvs = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      uvs[index * 2] = (x + 0.5) / width;
      uvs[index * 2 + 1] = (y + 0.5) / height;
    }
  }
  return uvs;
}

export function writeVec3(data: Float32Array, index: number, x: number, y: number, z: number): void {
  const offset = index * 4;
  data[offset] = x;
  data[offset + 1] = y;
  data[offset + 2] = z;
  data[offset + 3] = 1;
}
