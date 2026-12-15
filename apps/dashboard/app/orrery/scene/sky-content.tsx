'use client';

import { useFrame } from '@react-three/fiber';
import { damp3 } from 'maath/easing';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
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
  type MeshPhysicalMaterial,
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

import { placeLabelBoxes, type SceneLabel } from './labels';
import { PALETTE, hueColor } from './palette';
import { Grade, Studio } from './grade';
import { StarRig } from './stars';

const PLANETS = 160;
const GHOSTS = 200;
const MEMORY = 400;
const RINGS = 320;
const MOONS = 80;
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
  const horizonRef = useRef<InstancedMesh>(null);
  const emberRef = useRef<Points>(null);
  const cashRef = useRef<Points>(null);
  const solidMat = useRef<MeshPhysicalMaterial>(null);
  const hollowMat = useRef<MeshPhysicalMaterial>(null);
  const order = useRef<{ solid: string[]; hollow: string[]; hatch: string[] }>({ solid: [], hollow: [], hatch: [] });
  const springs = useRef(new Map<string, Spring>());
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const scratch = useMemo(() => new Vector3(), []);
  const hatch = useHatch();
  const sprite = useSoftSprite();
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
    stepStars(state, clock.elapsedTime, reduced, dummy, color, null, horizonRef.current);
    stepMemory(state, dummy, color, memoryRef.current);
    stepGhosts(state, dummy, color, ghostRef.current);
    stepEmbers(state, clock.elapsedTime, emberRef.current, scratch);
    if (solidMat.current) solidMat.current.wireframe = state.level === 'row';
    aimCamera(state, camera, size.width, size.height, flight.current, scratch, Math.min(delta, 0.05));
    projectLabels(state, camera, size.width, size.height, scratch);
    if (state.view !== 'compare') gl.setScissorTest(false);
  });

  return (
    <>
      <color attach="background" args={[PALETTE.void]} />
      <ambientLight intensity={0.18} />
      <Studio />
      <Suspense fallback={null}>
        <StarRig world={props.world} visible={props.view !== 'mind'} showNames={props.level === 'galaxy'} />
      </Suspense>
      <instancedMesh ref={horizonRef} args={[undefined, undefined, 3]} frustumCulled={false}>
        <torusGeometry args={[1, 0.0075, 12, 256]} />
        <meshStandardMaterial emissive={PALETTE.horizon} emissiveIntensity={3.2} color={PALETTE.horizon} roughness={0.25} metalness={0.2} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={solidRef} args={[undefined, undefined, PLANETS]} frustumCulled={false} onClick={(event) => pick(event.instanceId, order.current.solid, propsRef.current.onSelect, () => event.stopPropagation())}>
        <sphereGeometry args={[1, 64, 40]} />
        <meshPhysicalMaterial ref={solidMat} roughness={0.18} metalness={0.42} clearcoat={1} clearcoatRoughness={0.08} iridescence={0.7} iridescenceIOR={1.3} envMapIntensity={1.2} />
      </instancedMesh>
      <instancedMesh ref={hollowRef} args={[undefined, undefined, PLANETS]} frustumCulled={false} onClick={(event) => pick(event.instanceId, order.current.hollow, propsRef.current.onSelect, () => event.stopPropagation())}>
        <sphereGeometry args={[1, 48, 32]} />
        <meshPhysicalMaterial ref={hollowMat} transmission={0.92} thickness={0.55} roughness={0.06} metalness={0.05} iridescence={1} iridescenceIOR={1.4} ior={1.45} transparent opacity={0.92} envMapIntensity={1.4} />
      </instancedMesh>
      <instancedMesh ref={hatchRef} args={[undefined, undefined, PLANETS]} frustumCulled={false} onClick={(event) => pick(event.instanceId, order.current.hatch, propsRef.current.onSelect, () => event.stopPropagation())}>
        <sphereGeometry args={[1, 40, 28]} />
        <meshPhysicalMaterial map={hatch ?? undefined} color={PALETTE.nosignal} roughness={0.92} metalness={0} envMapIntensity={0.2} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[undefined, undefined, RINGS]} frustumCulled={false}>
        <torusGeometry args={[1, 0.045, 16, 64]} />
        <meshStandardMaterial color={PALETTE.horizon} emissive={PALETTE.horizon} emissiveIntensity={2.2} toneMapped={false} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={splitRef} args={[undefined, undefined, PLANETS]} frustumCulled={false}>
        <torusGeometry args={[1, 0.04, 12, 48, Math.PI * 1.35]} />
        <meshStandardMaterial color={PALETTE.horizon} emissive={PALETTE.horizon} emissiveIntensity={2.2} toneMapped={false} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={moonRef} args={[undefined, undefined, MOONS]} frustumCulled={false}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshPhysicalMaterial color={PALETTE.starlight} roughness={0.22} metalness={0.6} clearcoat={1} />
      </instancedMesh>
      <instancedMesh ref={memoryRef} args={[undefined, undefined, MEMORY]} frustumCulled={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial emissive="#ffffff" emissiveIntensity={2.4} toneMapped={false} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={ghostRef} args={[undefined, undefined, GHOSTS]} frustumCulled={false}>
        <sphereGeometry args={[1, 32, 24]} />
        <meshPhysicalMaterial transparent opacity={0.38} transmission={0.72} thickness={0.3} roughness={0.12} depthWrite={false} />
      </instancedMesh>
      <points ref={emberRef} frustumCulled={false} visible={props.view === 'sky' && !props.reduced}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(EMBERS * 3), 3]} />
        </bufferGeometry>
        <pointsMaterial map={sprite ?? undefined} color={PALETTE.ember} size={0.08} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} sizeAttenuation />
      </points>
      <points ref={cashRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(CASH * 3), 3]} />
        </bufferGeometry>
        <pointsMaterial map={sprite ?? undefined} color={PALETTE.dust} size={0.035} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} sizeAttenuation />
      </points>
      <NebulaBodies world={props.world} view={props.view} />
      <NebulaFilaments world={props.world} view={props.view} />
      <Grade tier={props.tier} enabled={props.view !== 'compare' && !props.reduced} />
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
    const bodyScale = 0.062 * scale * selected;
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
      dummy.scale.setScalar(bodyScale * 0.32);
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
    dummy.scale.setScalar(show ? (measured ? 0.018 + (star.brightness.value ?? 0) * 0.03 : 0.012) : 0.0001);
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
    dummy.scale.setScalar(state.view === 'mind' ? 0.0001 : 0.048);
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

function useSoftSprite(): CanvasTexture | null {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const paint = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    paint.addColorStop(0, 'rgba(255,255,255,1)');
    paint.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    paint.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, 64, 64);
    const next = new CanvasTexture(canvas);
    next.colorSpace = SRGBColorSpace;
    return next;
  }, []);
  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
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
    for (let n = 0; n < 5 && index < EMBERS; n += 1) {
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
  camera: Camera,
  width: number,
  height: number,
  flight: { key: string; from: Vector3; to: Vector3; lookFrom: Vector3; lookTo: Vector3; started: number },
  scratch: Vector3,
  delta: number,
) {
  if (state.view === 'compare') return;
  const target = lookTarget(state);
  const distance = state.view === 'mind' ? 9.2 : state.distance;
  const pose = cameraPosition(target, distance, state.azimuth, state.polar);
  flight.to.set(pose.x, pose.y, pose.z);
  flight.lookTo.set(target.x, target.y, target.z);
  if (state.reduced) {
    camera.position.copy(flight.to);
    flight.lookFrom.copy(flight.lookTo);
  } else {
    damp3(camera.position, flight.to, 0.34, delta);
    damp3(flight.lookFrom, flight.lookTo, 0.34, delta);
  }
  scratch.copy(flight.lookFrom);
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
  const boxes = [];
  const anchors = new Map<string, { x: number; y: number; show: boolean }>();
  for (const label of state.labels) {
    const node = state.labelRefs.current.get(label.id);
    if (!node) continue;
    scratch.set(label.x, label.y, label.z);
    scratch.project(camera);
    const show = scratch.z < 1 && state.view !== 'compare';
    const x = (scratch.x * 0.5 + 0.5) * width;
    const y = (-scratch.y * 0.5 + 0.5) * height;
    anchors.set(label.id, { x, y, show });
    boxes.push({
      id: label.id,
      anchorX: x,
      anchorY: y,
      width: Math.max(node.offsetWidth, 36),
      height: Math.max(node.offsetHeight, 14),
      priority: label.priority,
    });
  }
  const placed = placeLabelBoxes(boxes, [
    { x: 0, y: 0, w: width, h: 64 },
    { x: 0, y: 48, w: Math.min(168, width * 0.46), h: 72 },
  ]);
  for (const spot of placed) {
    const node = state.labelRefs.current.get(spot.id);
    const anchor = anchors.get(spot.id);
    if (!node || !anchor) continue;
    const show = spot.visible && anchor.show;
    node.style.opacity = show ? '1' : '0';
    node.style.left = `${spot.x}px`;
    node.style.top = `${spot.y}px`;
    const leader = node.querySelector('.orrery-leader');
    if (!(leader instanceof HTMLElement)) continue;
    const dx = anchor.x - (spot.x + node.offsetWidth / 2);
    const dy = anchor.y - (spot.y + node.offsetHeight / 2);
    const length = Math.hypot(dx, dy);
    leader.style.width = `${length}px`;
    leader.style.transform = `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`;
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
