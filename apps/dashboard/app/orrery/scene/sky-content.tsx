'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  InstancedMesh,
  Object3D,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type MeshBasicMaterial,
  type Points,
} from 'three';

import { fieldAngle } from '../../../lib/field-bodies';
import {
  cameraPosition,
  planetWorld,
  stepBodySpring,
  type LadderLevel,
  type OrreryWorld,
  type RenderTier,
} from '../../../lib/orrery';
import type { BooksStewardSlug } from '../../../lib/steward-books';

import type { SceneLabel } from './labels';
import { PALETTE, hueColor } from './palette';

const PLANETS = 160;
const GHOSTS = 200;
const MEMORY = 400;
const RINGS = 320;
const MOONS = 80;
const DEPLOY = 96;
const EMBERS = 256;
const CASH = 180;

type SkyProps = {
  world: OrreryWorld;
  level: LadderLevel;
  distance: number;
  azimuth: number;
  polar: number;
  focus: BooksStewardSlug | null;
  selectedId: string | null;
  view: 'sky' | 'mind' | 'compare';
  showGhosts: boolean;
  reduced: boolean;
  tier: RenderTier;
  labels: readonly SceneLabel[];
  labelRefs: { readonly current: Map<string, HTMLButtonElement> };
  onSelect: (id: string) => void;
};

type Spring = { radius: number; velocity: number; angle: number };

export function SkyContent(props: SkyProps) {
  const propsRef = useRef(props);
  useLayoutEffect(() => {
    propsRef.current = props;
  });
  const solidRef = useRef<InstancedMesh>(null);
  const hollowRef = useRef<InstancedMesh>(null);
  const hatchRef = useRef<InstancedMesh>(null);
  const ringRef = useRef<InstancedMesh>(null);
  const splitRef = useRef<InstancedMesh>(null);
  const moonRef = useRef<InstancedMesh>(null);
  const ghostRef = useRef<InstancedMesh>(null);
  const memoryRef = useRef<InstancedMesh>(null);
  const starRef = useRef<InstancedMesh>(null);
  const horizonRef = useRef<InstancedMesh>(null);
  const deployRef = useRef<InstancedMesh>(null);
  const emberRef = useRef<Points>(null);
  const cashRef = useRef<Points>(null);
  const solidMat = useRef<MeshBasicMaterial>(null);
  const hollowMat = useRef<MeshBasicMaterial>(null);
  const order = useRef<{ solid: string[]; hollow: string[]; hatch: string[] }>({ solid: [], hollow: [], hatch: [] });
  const springs = useRef(new Map<string, Spring>());
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const scratch = useMemo(() => new Vector3(), []);
  const hatch = useHatch();
  const cash = useMemo(() => cashCloud(props.world), [props.world]);
  const flight = useRef({ key: '', from: new Vector3(), to: new Vector3(), lookFrom: new Vector3(), lookTo: new Vector3(), started: 0 });

  useEffect(() => {
    const geometry = cashRef.current?.geometry;
    const attribute = geometry?.getAttribute('position');
    if (attribute instanceof BufferAttribute && attribute.array instanceof Float32Array) {
      attribute.array.set(cash);
      attribute.needsUpdate = true;
    }
  }, [cash]);

  useFrame(({ clock, camera, size, gl }, delta) => {
    const state = propsRef.current;
    const reduced = state.reduced || state.tier === 'low';
    stepPlanets(state, clock.elapsedTime, Math.min(delta, 0.05), reduced, dummy, color, springs.current, order, {
      solid: solidRef.current,
      hollow: hollowRef.current,
      hatch: hatchRef.current,
      rings: ringRef.current,
      split: splitRef.current,
      moons: moonRef.current,
    });
    stepStars(state, clock.elapsedTime, reduced, dummy, color, starRef.current, horizonRef.current);
    stepMemory(state, dummy, color, memoryRef.current);
    stepGhosts(state, dummy, color, ghostRef.current);
    stepDeploy(state, dummy, deployRef.current);
    stepEmbers(state, clock.elapsedTime, emberRef.current, scratch);
    if (solidMat.current) solidMat.current.wireframe = state.level === 'row';
    if (hollowMat.current) hollowMat.current.wireframe = true;
    aimCamera(state, clock.elapsedTime, camera, size.width, size.height, flight.current, scratch);
    projectLabels(state, camera, size.width, size.height, scratch);
    if (state.view !== 'compare') gl.setScissorTest(false);
  });

  return (
    <>
      <color attach="background" args={[PALETTE.void]} />
      <instancedMesh ref={starRef} args={[undefined, undefined, 3]} frustumCulled={false}>
        <sphereGeometry args={[0.22, 16, 12]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={horizonRef} args={[undefined, undefined, 3]} frustumCulled={false}>
        <torusGeometry args={[1, 0.012, 6, 64]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={solidRef} args={[undefined, undefined, PLANETS]} frustumCulled={false} onClick={(event) => pick(event.instanceId, order.current.solid, propsRef.current.onSelect, () => event.stopPropagation())}>
        <sphereGeometry args={[0.085, 12, 8]} />
        <meshBasicMaterial ref={solidMat} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={hollowRef} args={[undefined, undefined, PLANETS]} frustumCulled={false} onClick={(event) => pick(event.instanceId, order.current.hollow, propsRef.current.onSelect, () => event.stopPropagation())}>
        <sphereGeometry args={[0.085, 10, 8]} />
        <meshBasicMaterial ref={hollowMat} wireframe toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={hatchRef} args={[undefined, undefined, PLANETS]} frustumCulled={false} onClick={(event) => pick(event.instanceId, order.current.hatch, propsRef.current.onSelect, () => event.stopPropagation())}>
        <sphereGeometry args={[0.08, 10, 8]} />
        <meshBasicMaterial map={hatch ?? undefined} color={PALETTE.nosignal} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[undefined, undefined, RINGS]} frustumCulled={false}>
        <torusGeometry args={[1, 0.14, 6, 24]} />
        <meshBasicMaterial color={PALETTE.horizon} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={splitRef} args={[undefined, undefined, PLANETS]} frustumCulled={false}>
        <torusGeometry args={[1, 0.14, 6, 20, Math.PI * 1.35]} />
        <meshBasicMaterial color={PALETTE.horizon} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={moonRef} args={[undefined, undefined, MOONS]} frustumCulled={false}>
        <sphereGeometry args={[0.028, 8, 6]} />
        <meshBasicMaterial color={PALETTE.starlight} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={memoryRef} args={[undefined, undefined, MEMORY]} frustumCulled={false}>
        <sphereGeometry args={[0.035, 6, 5]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={ghostRef} args={[undefined, undefined, GHOSTS]} frustumCulled={false}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial transparent opacity={0.45} depthWrite={false} wireframe toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={deployRef} args={[undefined, undefined, DEPLOY]} frustumCulled={false}>
        <boxGeometry args={[0.045, 0.02, 0.045]} />
        <meshBasicMaterial color={PALETTE.ion} toneMapped={false} />
      </instancedMesh>
      <points ref={emberRef} frustumCulled={false} visible={props.tier !== 'low' && props.view === 'sky'}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(EMBERS * 3), 3]} />
        </bufferGeometry>
        <pointsMaterial color={PALETTE.ember} size={0.035} toneMapped={false} depthWrite={false} />
      </points>
      <points ref={cashRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(CASH * 3), 3]} />
        </bufferGeometry>
        <pointsMaterial color={PALETTE.dust} size={0.03} toneMapped={false} />
      </points>
      <NebulaBodies world={props.world} view={props.view} />
      <NebulaFilaments world={props.world} view={props.view} />
      {props.view === 'compare' ? <ComparePass world={props.world} /> : null}
    </>
  );
}

function useHatch(): CanvasTexture | null {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = PALETTE.nosignal;
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = PALETTE.dust;
    ctx.lineWidth = 4;
    for (let i = -64; i < 128; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.stroke();
    }
    const next = new CanvasTexture(canvas);
    next.colorSpace = SRGBColorSpace;
    return next;
  }, []);
  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
}

function pick(
  instanceId: number | undefined,
  ids: readonly string[],
  onSelect: (id: string) => void,
  stop: () => void,
) {
  stop();
  if (instanceId === undefined) return;
  const id = ids[instanceId];
  if (id) onSelect(id);
}

function hide(mesh: InstancedMesh | null, index: number, dummy: Object3D) {
  dummy.position.set(0, -40, 0);
  dummy.scale.setScalar(0.0001);
  dummy.rotation.set(0, 0, 0);
  dummy.updateMatrix();
  mesh?.setMatrixAt(index, dummy.matrix);
}

function stepPlanets(
  state: SkyProps,
  elapsed: number,
  delta: number,
  reduced: boolean,
  dummy: Object3D,
  color: Color,
  springs: Map<string, Spring>,
  order: { current: { solid: string[]; hollow: string[]; hatch: string[] } },
  meshes: {
    solid: InstancedMesh | null;
    hollow: InstancedMesh | null;
    hatch: InstancedMesh | null;
    rings: InstancedMesh | null;
    split: InstancedMesh | null;
    moons: InstancedMesh | null;
  },
) {
  const show = state.view !== 'mind';
  const wanted = new Set(state.world.planets.map((planet) => planet.id));
  for (const planet of state.world.planets) {
    const spring = springs.get(planet.id) ?? { radius: planet.placementRadius, velocity: 0, angle: planet.angle };
    const stepped = reduced
      ? { position: planet.placementRadius, velocity: 0 }
      : stepBodySpring(spring.radius, spring.velocity, planet.placementRadius, delta);
    const spin = planet.omega !== null && !reduced ? elapsed * planet.omega : 0;
    springs.set(planet.id, { radius: stepped.position, velocity: stepped.velocity, angle: planet.angle + spin });
  }
  for (const id of springs.keys()) {
    if (!wanted.has(id)) springs.delete(id);
  }
  const ids = [...springs.keys()].slice(0, PLANETS);
  order.current = { solid: [], hollow: [], hatch: [] };
  let ring = 0;
  let split = 0;
  let moon = 0;
  const buckets = { solid: 0, hollow: 0, hatch: 0 };
  for (const id of ids) {
    const planet = state.world.planets.find((row) => row.id === id);
    const spring = springs.get(id);
    if (!planet || !spring || !show) continue;
    const world = planetWorld(planet.steward, spring.angle, spring.radius);
    const pulse = planet.pulse.state === 'stored' && planet.pulse.value !== null && !reduced
      ? 1 + Math.sin(elapsed * (1.2 + Math.min(Math.abs(planet.pulse.value), 12))) * 0.035
      : 1;
    const scale = planet.scale * pulse;
    const selected = planet.id === state.selectedId ? 1.25 : 1;
    const bodyScale = 0.085 * scale * selected;
    dummy.position.set(world.x, world.y, world.z);
    dummy.scale.setScalar(bodyScale);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    const bucket = planet.kind === 'unmarked' ? 'hatch' : planet.hue === 'down' ? 'hollow' : 'solid';
    const mesh = meshes[bucket];
    const index = buckets[bucket];
    if (index < PLANETS) {
      mesh?.setMatrixAt(index, dummy.matrix);
      color.set(bucket === 'hatch' ? PALETTE.nosignal : hueColor(planet.hue));
      mesh?.setColorAt(index, color);
      order.current[bucket].push(id);
      buckets[bucket] += 1;
    }
    if (planet.rings.state === 'stored' && planet.rings.value) {
      const plan = planet.rings.value;
      if (plan.split && split < PLANETS) {
        dummy.scale.setScalar(bodyScale * 1.85);
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        meshes.split?.setMatrixAt(split, dummy.matrix);
        split += 1;
      }
      for (let n = 0; n < plan.count && ring < RINGS; n += 1) {
        dummy.scale.setScalar(bodyScale * (1.55 + n * 0.42));
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        meshes.rings?.setMatrixAt(ring, dummy.matrix);
        ring += 1;
      }
    }
    if (planet.earnings && planet.earnings.close.state === 'stored' && planet.earnings.close.value !== null && moon < MOONS) {
      const close = planet.earnings.close.value;
      const orbit = bodyScale * (3.2 - close * 1.4);
      const ang = spring.angle + elapsed * 0.4;
      dummy.position.set(world.x + Math.sin(ang) * orbit, world.y + 0.04, world.z + Math.cos(ang) * orbit);
      dummy.scale.setScalar(0.55);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      meshes.moons?.setMatrixAt(moon, dummy.matrix);
      moon += 1;
    }
  }
  for (let index = buckets.solid; index < PLANETS; index += 1) hide(meshes.solid, index, dummy);
  for (let index = buckets.hollow; index < PLANETS; index += 1) hide(meshes.hollow, index, dummy);
  for (let index = buckets.hatch; index < PLANETS; index += 1) hide(meshes.hatch, index, dummy);
  for (let index = ring; index < RINGS; index += 1) hide(meshes.rings, index, dummy);
  for (let index = split; index < PLANETS; index += 1) hide(meshes.split, index, dummy);
  for (let index = moon; index < MOONS; index += 1) hide(meshes.moons, index, dummy);
  touch(meshes.solid);
  touch(meshes.hollow);
  touch(meshes.hatch);
  touch(meshes.rings);
  touch(meshes.split);
  touch(meshes.moons);
}

function touch(mesh: InstancedMesh | null) {
  if (!mesh) return;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.visible = true;
}

function stepStars(
  state: SkyProps,
  elapsed: number,
  reduced: boolean,
  dummy: Object3D,
  color: Color,
  stars: InstancedMesh | null,
  horizons: InstancedMesh | null,
) {
  const show = state.view !== 'mind';
  const order = [...state.world.systems].sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''));
  state.world.systems.forEach((system, index) => {
    const rank = Math.max(0, order.findIndex((row) => row.slug === system.slug));
    const ignite = reduced ? 1 : Math.min(1, Math.max(0, (elapsed - rank * 0.22) / 0.45));
    dummy.position.set(system.origin.x, system.origin.y, system.origin.z);
    dummy.scale.setScalar(show ? ignite : 0.0001);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    stars?.setMatrixAt(index, dummy.matrix);
    color.set(system.star);
    stars?.setColorAt(index, color);
    const pulse = system.breath.state === 'stored' && system.breath.value !== null && !reduced
      ? 1 + Math.sin(elapsed * (1 + system.breath.value * 8)) * system.breath.value
      : 1;
    const threatened = state.world.planets.some((planet) => planet.steward === system.slug && planet.horizon === 'pulse');
    dummy.scale.setScalar((show ? 2.15 * pulse : 0.0001));
    dummy.rotation.set(Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    horizons?.setMatrixAt(index, dummy.matrix);
    color.set(threatened ? PALETTE.ember : PALETTE.horizon);
    horizons?.setColorAt(index, color);
  });
  touch(stars);
  touch(horizons);
}

function stepMemory(state: SkyProps, dummy: Object3D, color: Color, mesh: InstancedMesh | null) {
  const show = state.view === 'sky';
  state.world.memory.slice(0, MEMORY).forEach((star, index) => {
    const measured = star.brightness.state === 'stored' && star.brightness.value !== null;
    dummy.position.set(star.point.x, star.point.y, star.point.z);
    dummy.scale.setScalar(show ? (measured ? 0.45 + (star.brightness.value ?? 0) * 1.4 : 0.35) : 0.0001);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh?.setMatrixAt(index, dummy.matrix);
    color.set(measured ? hueColor(star.hue) : PALETTE.nosignal);
    mesh?.setColorAt(index, color);
  });
  for (let index = Math.min(state.world.memory.length, MEMORY); index < MEMORY; index += 1) hide(mesh, index, dummy);
  touch(mesh);
}

function stepGhosts(state: SkyProps, dummy: Object3D, color: Color, mesh: InstancedMesh | null) {
  const ghosts = state.showGhosts && state.world.ghosts.feed === 'stored' ? state.world.ghosts.ghosts : [];
  ghosts.slice(0, GHOSTS).forEach((ghost, index) => {
    dummy.position.set(ghost.world.x, ghost.world.y, ghost.world.z);
    dummy.scale.setScalar(state.view === 'mind' ? 0.0001 : 0.7);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh?.setMatrixAt(index, dummy.matrix);
    const tint = ghost.placement.state === 'missing'
      ? PALETTE.nosignal
      : ghost.verdict === 'save'
        ? PALETTE.aurora
        : ghost.verdict === 'miss'
          ? PALETTE.horizon
          : PALETTE.dust;
    color.set(tint);
    mesh?.setColorAt(index, color);
  });
  for (let index = Math.min(ghosts.length, GHOSTS); index < GHOSTS; index += 1) hide(mesh, index, dummy);
  if (mesh) mesh.visible = ghosts.length > 0 && state.view !== 'mind';
  touch(mesh);
}

function stepDeploy(state: SkyProps, dummy: Object3D, mesh: InstancedMesh | null) {
  let index = 0;
  const show = state.view !== 'mind';
  for (const system of state.world.systems) {
    const ratio = system.deployed.state === 'stored' && system.deployed.value !== null ? system.deployed.value : null;
    const lit = ratio === null ? 0 : Math.min(32, Math.round(Math.min(Math.max(ratio, 0), 1) * 32));
    for (let step = 0; step < 32 && index < DEPLOY; step += 1) {
      const angle = -Math.PI / 2 + (step / 32) * Math.PI * 2;
      const on = show && step < lit;
      dummy.position.set(
        system.origin.x + Math.sin(angle) * 0.72,
        on ? system.origin.y : -40,
        system.origin.z + Math.cos(angle) * 0.72,
      );
      dummy.scale.setScalar(on ? 1 : 0.0001);
      dummy.rotation.set(0, -angle, 0);
      dummy.updateMatrix();
      mesh?.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  }
  for (; index < DEPLOY; index += 1) hide(mesh, index, dummy);
  touch(mesh);
}

function stepEmbers(state: SkyProps, elapsed: number, mesh: Points | null, scratch: Vector3) {
  const attribute = mesh?.geometry.getAttribute('position');
  if (!(attribute instanceof BufferAttribute) || !(attribute.array instanceof Float32Array) || !mesh) return;
  const array = attribute.array;
  array.fill(0);
  if (state.tier === 'low' || state.reduced || state.view !== 'sky') {
    mesh.visible = false;
    return;
  }
  let index = 0;
  for (const planet of state.world.planets) {
    if (planet.horizon !== 'ember' && planet.horizon !== 'pulse') continue;
    const system = state.world.systems.find((row) => row.slug === planet.steward);
    if (!system) continue;
    scratch.set(planet.world.x - system.origin.x, 0, planet.world.z - system.origin.z);
    if (scratch.lengthSq() < 1e-6) continue;
    scratch.normalize();
    for (let n = 0; n < 12 && index < EMBERS; n += 1) {
      const along = ((n / 12) + (elapsed * 0.15) % 1) * 0.7;
      array[index * 3] = planet.world.x + scratch.x * along;
      array[index * 3 + 1] = (n % 3) * 0.02;
      array[index * 3 + 2] = planet.world.z + scratch.z * along;
      index += 1;
    }
  }
  for (let cursor = index; cursor < EMBERS; cursor += 1) {
    array[cursor * 3 + 1] = -40;
  }
  attribute.needsUpdate = true;
  mesh.visible = index > 0;
}

function aimCamera(
  state: SkyProps,
  elapsed: number,
  camera: Camera,
  width: number,
  height: number,
  flight: { key: string; from: Vector3; to: Vector3; lookFrom: Vector3; lookTo: Vector3; started: number },
  scratch: Vector3,
) {
  if (state.view === 'compare') return;
  const target = lookTarget(state);
  const distance = state.view === 'mind' ? 8 : state.distance;
  const pose = cameraPosition(target, distance, state.azimuth, state.polar);
  const key = `${state.view}:${target.x.toFixed(2)}:${target.z.toFixed(2)}:${distance.toFixed(2)}:${state.azimuth.toFixed(2)}`;
  if (flight.key !== key) {
    flight.key = key;
    flight.from.copy(camera.position);
    flight.lookFrom.copy(scratch);
    flight.to.set(pose.x, pose.y, pose.z);
    flight.lookTo.set(target.x, target.y, target.z);
    flight.started = elapsed;
  }
  const t = state.reduced || state.tier === 'low' ? 1 : Math.min(1, (elapsed - flight.started) / 1.1);
  camera.position.lerpVectors(flight.from, flight.to, t);
  scratch.lerpVectors(flight.lookFrom, flight.lookTo, t);
  camera.lookAt(scratch);
  const aspect = width / Math.max(height, 1);
  if (camera instanceof PerspectiveCamera && camera.aspect !== aspect) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
}

function lookTarget(state: SkyProps) {
  if (state.view === 'mind' || state.level === 'galaxy') return { x: 0, y: 0, z: 0 };
  const planet = state.world.planets.find((row) => row.id === state.selectedId);
  if (planet && state.level !== 'system') return planet.world;
  const system = state.world.systems.find((row) => row.slug === state.focus);
  return system?.origin ?? { x: 0, y: 0, z: 0 };
}

function projectLabels(
  state: SkyProps,
  camera: Camera,
  width: number,
  height: number,
  scratch: Vector3,
) {
  for (const label of state.labels) {
    const node = state.labelRefs.current.get(label.id);
    if (!node) continue;
    scratch.set(label.x, label.y, label.z);
    scratch.project(camera);
    const visible = scratch.z < 1 && state.view !== 'compare';
    node.style.opacity = visible ? '1' : '0';
    node.style.left = `${(scratch.x * 0.5 + 0.5) * width}px`;
    node.style.top = `${(-scratch.y * 0.5 + 0.5) * height}px`;
  }
}

function cashCloud(world: OrreryWorld): Float32Array {
  const array = new Float32Array(CASH * 3);
  array.fill(0);
  for (let i = 1; i < CASH * 3; i += 3) array[i] = -40;
  let index = 0;
  for (const system of world.systems) {
    if (system.cashRatio.state !== 'stored' || system.cashRatio.value === null || !(system.cashRatio.value > 0)) continue;
    const count = Math.min(40, Math.max(1, Math.round(system.cashRatio.value * 40)));
    for (let step = 0; step < count && index < CASH; step += 1) {
      const angle = fieldAngle(`${system.slug}:cash:${step}`);
      const radius = 0.28 + (step / 40) * 0.5;
      array[index * 3] = system.origin.x + Math.sin(angle) * radius;
      array[index * 3 + 1] = system.origin.y;
      array[index * 3 + 2] = system.origin.z + Math.cos(angle) * radius;
      index += 1;
    }
  }
  return array;
}

function NebulaFilaments({ world, view }: { world: OrreryWorld; view: SkyProps['view'] }) {
  const ref = useRef<BufferGeometry>(null);
  useEffect(() => {
    const geometry = ref.current;
    if (!geometry) return;
    const array = new Float32Array(Math.max(world.filaments.length, 1) * 6);
    world.filaments.forEach((filament, index) => {
      array[index * 6] = filament.from.x;
      array[index * 6 + 1] = filament.from.y;
      array[index * 6 + 2] = filament.from.z;
      array[index * 6 + 3] = filament.to.x;
      array[index * 6 + 4] = filament.to.y;
      array[index * 6 + 5] = filament.to.z;
    });
    geometry.setAttribute('position', new BufferAttribute(array, 3));
  }, [world.filaments]);
  return (
    <lineSegments visible={view === 'mind'} frustumCulled={false}>
      <bufferGeometry ref={ref} />
      <lineBasicMaterial color={PALETTE.dust} />
    </lineSegments>
  );
}

function NebulaBodies({ world, view }: { world: OrreryWorld; view: SkyProps['view'] }) {
  const coreRef = useRef<InstancedMesh>(null);
  const remnantRef = useRef<InstancedMesh>(null);
  const paperRef = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  useFrame(() => {
    const show = view === 'mind';
    let cores = 0;
    let remnants = 0;
    let papers = 0;
    for (const body of world.nebula) {
      dummy.position.set(body.point.x, body.point.y, body.point.z);
      dummy.rotation.set(0, 0, 0);
      const mesh = body.kind === 'killed' || body.kind === 'retired'
        ? remnantRef.current
        : body.kind === 'paper'
          ? paperRef.current
          : coreRef.current;
      const index = body.kind === 'killed' || body.kind === 'retired'
        ? remnants
        : body.kind === 'paper'
          ? papers
          : cores;
      if (!mesh || index >= 80) continue;
      const lit = body.kind === 'paper'
        ? (body.paperReturn.state === 'stored' && body.paperReturn.value !== null
          ? (body.paperReturn.value >= 0 ? PALETTE.aurora : PALETTE.ember)
          : PALETTE.nosignal)
        : body.kind === 'killed'
          ? PALETTE.ember
          : body.kind === 'survivor'
            ? PALETTE.ion
            : PALETTE.starlight;
      dummy.scale.setScalar(show ? (body.kind === 'survivor' ? 1.2 : 0.8) : 0.0001);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      color.set(lit);
      mesh.setColorAt(index, color);
      if (body.kind === 'killed' || body.kind === 'retired') remnants += 1;
      else if (body.kind === 'paper') papers += 1;
      else cores += 1;
    }
    for (let index = cores; index < 80; index += 1) hide(coreRef.current, index, dummy);
    for (let index = remnants; index < 80; index += 1) hide(remnantRef.current, index, dummy);
    for (let index = papers; index < 80; index += 1) hide(paperRef.current, index, dummy);
    touch(coreRef.current);
    touch(remnantRef.current);
    touch(paperRef.current);
  });
  return (
    <>
      <instancedMesh ref={coreRef} args={[undefined, undefined, 80]} frustumCulled={false}>
        <sphereGeometry args={[0.12, 10, 8]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={remnantRef} args={[undefined, undefined, 80]} frustumCulled={false}>
        <sphereGeometry args={[0.1, 8, 6]} />
        <meshBasicMaterial wireframe toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={paperRef} args={[undefined, undefined, 80]} frustumCulled={false}>
        <torusGeometry args={[0.16, 0.03, 6, 16]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

function ComparePass({ world }: { world: OrreryWorld }) {
  const scratch = useMemo(() => new Vector3(), []);
  useFrame(({ gl, scene, camera, size }) => {
    const width = Math.max(1, Math.floor(size.width / 3));
    gl.autoClear = false;
    gl.setScissorTest(true);
    world.systems.forEach((system, index) => {
      const left = index * width;
      const column = index === 2 ? size.width - left : width;
      gl.setViewport(left, 0, column, size.height);
      gl.setScissor(left, 0, column, size.height);
      gl.setClearColor(PALETTE.void, 1);
      gl.clear(true, true, true);
      const pose = cameraPosition(system.origin, 4.8, 0.4, 1.08);
      camera.position.set(pose.x, pose.y, pose.z);
      scratch.set(system.origin.x, system.origin.y, system.origin.z);
      camera.lookAt(scratch);
      if (camera instanceof PerspectiveCamera) {
        camera.aspect = column / Math.max(size.height, 1);
        camera.updateProjectionMatrix();
      }
      gl.render(scene, camera);
    });
    gl.setScissorTest(false);
    gl.autoClear = true;
  }, 1);
  return null;
}
