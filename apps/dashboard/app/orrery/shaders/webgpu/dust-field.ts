import {
  AdditiveBlending,
  Color,
  PerspectiveCamera,
  Scene,
  Sprite,
  SpriteNodeMaterial,
  WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  float,
  hash,
  instanceIndex,
  instancedArray,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';

import { hexChannels } from '../color';
import { clampCount } from '../signals';
import { ORRERY_BUDGET } from '../tokens';

export interface DustFieldMountProps {
  /** `drift` is the nebula curl. `gather` pulls toward `targets`. */
  mode: 'drift' | 'gather';
  count: number;
  color: string;
  emissive: number;
  /** Sprite scale in world units. WebGPU points themselves stay 1px, so this is a sprite. */
  size: number;
  spread: number;
  speed: number;
  /** 0 dust, 1 sitting on `targets`. Ignored for drift. */
  assemble: number;
  background: string;
  /** xyz, length `count * 3`. Required for gather. */
  targets: Float32Array | null;
  reducedMotion: boolean;
}

export interface DustFieldHandle {
  backend: 'compute';
  dispose: () => void;
}

/**
 * TSL compute particles on a WebGPURenderer. Loaded only when the caller
 * sets the renderer flag. The default desk path never imports this module.
 */
export async function mountDustField(
  canvas: HTMLCanvasElement,
  props: DustFieldMountProps,
): Promise<DustFieldHandle> {
  const channels = hexChannels(props.color);
  const background = hexChannels(props.background);
  if (!channels || !background) {
    throw new Error('WebGPU dust needs hex colors.');
  }
  if (props.mode === 'gather' && (props.targets === null || props.targets.length < 3)) {
    throw new Error('Gather mode needs target positions.');
  }

  const count = clampCount(props.count, ORRERY_BUDGET.particlesWebgpu);
  if (count === 0) throw new Error('Particle count is zero after the WebGPU cap.');

  const renderer = new WebGPURenderer({ canvas, antialias: false, alpha: false });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ORRERY_BUDGET.dprMax));

  const scene = new Scene();
  scene.background = new Color(background.r, background.g, background.b);
  const camera = new PerspectiveCamera(42, 1, 0.1, 40);
  camera.position.set(0, 0, 3.2);

  const spread = uniform(props.spread);
  const speed = uniform(props.speed);
  const assemble = uniform(props.assemble);
  const positions = instancedArray(count, 'vec3');
  const goals = props.mode === 'gather' && props.targets
    ? instancedArray(props.targets, 'vec3')
    : instancedArray(count, 'vec3');

  const init = Fn(() => {
    const i = float(instanceIndex);
    const origin = vec3(
      hash(i).sub(0.5),
      hash(i.add(19.2)).sub(0.5),
      hash(i.add(4.4)).sub(0.5),
    ).mul(spread);
    positions.element(instanceIndex).assign(origin);
  })().compute(count);

  const update = Fn(() => {
    const i = float(instanceIndex);
    const pos = positions.element(instanceIndex);
    const goal = goals.element(instanceIndex);
    const drift = vec3(
      hash(i.add(time)).sub(0.5),
      hash(i.add(time.mul(1.3)).add(2.0)).sub(0.5),
      hash(i.add(time.mul(0.7)).add(5.0)).sub(0.5),
    ).mul(speed);
    const curled = pos.add(drift);
    const gathered = pos.mul(float(1).sub(assemble)).add(goal.mul(assemble));
    const next = props.mode === 'gather' ? gathered : curled;
    pos.assign(next);
  })().compute(count);

  await renderer.computeAsync(init);

  const material = new SpriteNodeMaterial();
  material.positionNode = positions.toAttribute();
  material.colorNode = vec3(channels.r, channels.g, channels.b).mul(props.emissive);
  material.scaleNode = vec2(props.size, props.size);
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;

  const sprite = new Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;
  scene.add(sprite);

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  };
  resize();

  let frame = 0;
  let stopped = false;
  const loop = () => {
    if (stopped) return;
    spread.value = props.spread;
    speed.value = props.reducedMotion ? 0 : props.speed;
    assemble.value = props.assemble;
    if (!props.reducedMotion) renderer.compute(update);
    renderer.render(scene, camera);
    frame = window.requestAnimationFrame(loop);
  };
  if (props.reducedMotion) {
    renderer.render(scene, camera);
  } else {
    loop();
  }

  return {
    backend: 'compute',
    dispose() {
      stopped = true;
      window.cancelAnimationFrame(frame);
      material.dispose();
      renderer.dispose();
    },
  };
}
