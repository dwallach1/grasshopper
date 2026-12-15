'use client';

import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useMemo, useRef } from 'react';
import {
  Color,
  InstancedMesh,
  Object3D,
  Points,
  BufferAttribute,
  Vector3,
} from 'three';

import type { FieldBody, FieldSpark } from '../../lib/field-bodies';

const HUE: Record<FieldBody['hue'], string> = {
  up: '#3ee08f',
  down: '#ff6b57',
  flat: '#e2b657',
  unmarked: '#8b99a8',
};

const MAX_BODIES = 160;
const MAX_SPARKS = 240;

type Spring = {
  radius: number;
  angle: number;
  scale: number;
  targetRadius: number;
  targetScale: number;
  dying: boolean;
};

export function FieldCanvas({
  bodies,
  ghosts,
  sparks,
  cashRatio,
  breath,
  selected,
  onPick,
}: {
  bodies: readonly FieldBody[];
  ghosts: readonly FieldBody[];
  sparks: readonly FieldSpark[];
  cashRatio: number | null;
  breath: number | null;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  const coarse = useCoarsePointer();
  const labelRefs = useRef(new Map<string, HTMLButtonElement>());
  const shown = useMemo(() => bodies.filter((body) => body.life === 'live'), [bodies]);
  const ghostCap = ghosts.slice(0, 48);

  return (
    <div className="field-webgl" data-card-dragger="">
      <Canvas
        dpr={coarse ? [1, 1.15] : [1, 1.5]}
        camera={{ position: [2.4, 1.55, 2.8], fov: 42, near: 0.1, far: 20 }}
        gl={{
          antialias: !coarse,
          alpha: true,
          powerPreference: 'high-performance',
        }}
      >
        <color attach="background" args={['#05070b']} />
        <fog attach="fog" args={['#05070b', 4.5, 9]} />
        <ambientLight intensity={0.22} />
        <pointLight position={[2.2, 2.4, 1.2]} intensity={8} color="#fff4e4" />
        <Horizon breath={breath} />
        <CashRing ratio={cashRatio} />
        <BodyField
          bodies={shown}
          ghosts={ghostCap}
          sparks={sparks}
          selected={selected}
          labelRefs={labelRefs}
          onPick={onPick}
        />
        <Rig selected={selected} bodies={shown} />
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <Bloom
            luminanceThreshold={0.18}
            mipmapBlur
            intensity={coarse ? 0.45 : 0.85}
            radius={0.4}
          />
        </EffectComposer>
      </Canvas>
      <div className="field-labels">
        {shown.map((body) => (
          <button
            key={body.id}
            type="button"
            ref={(node) => {
              if (node) labelRefs.current.set(body.id, node);
              else labelRefs.current.delete(body.id);
            }}
            className={`field-label${selected === body.id ? ' on' : ''}`}
            onClick={() => onPick(body.id)}
          >
            {body.name}
            {body.kind === 'unmarked' ? ' · no line' : body.kind === 'near' ? ' · near the line' : body.kind === 'through' ? ' · through the line' : ''}
          </button>
        ))}
      </div>
      {ghosts.length > ghostCap.length ? (
        <p className="field-cap">{ghosts.length - ghostCap.length} closed names not drawn</p>
      ) : null}
    </div>
  );
}

function useCoarsePointer(): boolean {
  const ref = useRef(false);
  if (typeof window !== 'undefined' && !ref.current) {
    ref.current = window.matchMedia('(pointer: coarse)').matches;
  }
  return ref.current;
}

function Horizon({ breath }: { breath: number | null }) {
  const material = useRef<import('three').MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    const mat = material.current;
    if (!mat) return;
    const amp = breath ?? 0;
    mat.emissiveIntensity = 0.7 + (amp > 0 ? Math.sin(clock.elapsedTime * (1.2 + amp * 8)) * amp * 3 : 0);
  });
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[1, 0.014, 12, 96]} />
      <meshStandardMaterial
        ref={material}
        color="#e2b657"
        emissive="#e2b657"
        emissiveIntensity={0.8}
        roughness={0.25}
        toneMapped={false}
      />
    </mesh>
  );
}

function CashRing({ ratio }: { ratio: number | null }) {
  if (ratio === null || !(ratio > 0)) return null;
  const scale = (0.16 + Math.min(ratio, 1) * 0.28) / 0.2;
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]} scale={scale}>
      <torusGeometry args={[0.2, 0.004, 8, 64]} />
      <meshStandardMaterial
        color="#8ec8e8"
        emissive="#8ec8e8"
        emissiveIntensity={0.45}
        roughness={0.45}
        toneMapped={false}
      />
    </mesh>
  );
}

function posOf(angle: number, radius: number, y: number, out: Vector3): Vector3 {
  return out.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
}

function BodyField({
  bodies,
  ghosts,
  sparks,
  selected,
  labelRefs,
  onPick,
}: {
  bodies: readonly FieldBody[];
  ghosts: readonly FieldBody[];
  sparks: readonly FieldSpark[];
  selected: string | null;
  labelRefs: { readonly current: Map<string, HTMLButtonElement> };
  onPick: (id: string) => void;
}) {
  const liveRef = useRef<InstancedMesh>(null);
  const ghostRef = useRef<InstancedMesh>(null);
  const sparkRef = useRef<Points>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const scratch = useMemo(() => new Vector3(), []);
  const springs = useRef(new Map<string, Spring>());
  const order = useRef<string[]>([]);
  const ghostOrder = useRef<string[]>([]);
  const bodiesRef = useRef(bodies);
  const ghostsRef = useRef(ghosts);
  const sparksRef = useRef(sparks);
  const selectedRef = useRef(selected);
  bodiesRef.current = bodies;
  ghostsRef.current = ghosts;
  sparksRef.current = sparks;
  selectedRef.current = selected;
  const { camera, size } = useThree();

  useFrame((_, dt) => {
    const step = 1 - Math.exp(-6 * Math.min(dt, 0.05));
    const live = liveRef.current;
    const ghostMesh = ghostRef.current;
    if (!live || !ghostMesh) return;
    const wanted = new Set(bodiesRef.current.map((body) => body.id));
    for (const body of bodiesRef.current) {
      const target = 0.055 * body.size * (body.id === selectedRef.current ? 1.35 : 1);
      const spring = springs.current.get(body.id);
      if (!spring) {
        springs.current.set(body.id, {
          radius: body.radius,
          angle: body.angle,
          scale: 0.001,
          targetRadius: body.radius,
          targetScale: target,
          dying: false,
        });
      } else {
        spring.targetRadius = body.radius;
        spring.targetScale = target;
        spring.angle = body.angle;
        spring.dying = false;
      }
    }
    for (const [id, spring] of springs.current) {
      if (!wanted.has(id)) {
        spring.dying = true;
        spring.targetScale = 0;
      }
      spring.radius += (spring.targetRadius - spring.radius) * step;
      spring.scale += (spring.targetScale - spring.scale) * step;
      if (spring.dying && spring.scale < 0.004) springs.current.delete(id);
    }
    const hues = new Map(bodiesRef.current.map((body) => [body.id, body.hue]));
    const ids = [...springs.current.keys()].slice(0, MAX_BODIES);
    order.current = ids;
    ids.forEach((id, index) => {
      const spring = springs.current.get(id);
      if (!spring) return;
      posOf(spring.angle, spring.radius, 0, dummy.position);
      dummy.scale.setScalar(Math.max(spring.scale, 0.0001));
      dummy.updateMatrix();
      live.setMatrixAt(index, dummy.matrix);
      color.set(HUE[hues.get(id) ?? 'unmarked']);
      live.setColorAt(index, color);
    });
    for (let index = ids.length; index < MAX_BODIES; index += 1) {
      dummy.scale.setScalar(0.0001);
      dummy.position.set(0, -4, 0);
      dummy.updateMatrix();
      live.setMatrixAt(index, dummy.matrix);
    }
    live.instanceMatrix.needsUpdate = true;
    if (live.instanceColor) live.instanceColor.needsUpdate = true;

    ghostOrder.current = ghostsRef.current.map((body) => body.id);
    ghostsRef.current.forEach((body, index) => {
      posOf(body.angle, body.radius, -0.03, dummy.position);
      dummy.scale.setScalar(0.03 * body.size);
      dummy.updateMatrix();
      ghostMesh.setMatrixAt(index, dummy.matrix);
      color.set(HUE[body.hue]);
      ghostMesh.setColorAt(index, color);
    });
    for (let index = ghostsRef.current.length; index < 48; index += 1) {
      dummy.scale.setScalar(0.0001);
      dummy.position.set(0, -4, 0);
      dummy.updateMatrix();
      ghostMesh.setMatrixAt(index, dummy.matrix);
    }
    ghostMesh.instanceMatrix.needsUpdate = true;
    if (ghostMesh.instanceColor) ghostMesh.instanceColor.needsUpdate = true;

    const sparkMesh = sparkRef.current;
    const attribute = sparkMesh?.geometry.getAttribute('position');
    if (attribute instanceof BufferAttribute) {
      const array = attribute.array as Float32Array;
      array.fill(0);
      sparksRef.current.slice(0, MAX_SPARKS).forEach((spark, index) => {
        posOf(spark.angle, spark.radius, 0.02, scratch);
        array[index * 3] = scratch.x;
        array[index * 3 + 1] = scratch.y;
        array[index * 3 + 2] = scratch.z;
      });
      attribute.needsUpdate = true;
    }

    const width = size.width || 1;
    const height = size.height || 1;
    for (const [id, spring] of springs.current) {
      const node = labelRefs.current?.get(id);
      if (!node) continue;
      posOf(spring.angle, spring.radius, 0.08, scratch);
      scratch.project(camera);
      const visible = scratch.z < 1 && !spring.dying;
      node.style.opacity = visible ? '1' : '0';
      node.style.left = `${(scratch.x * 0.5 + 0.5) * width}px`;
      node.style.top = `${(-scratch.y * 0.5 + 0.5) * height}px`;
    }
  });

  return (
    <>
      <instancedMesh
        ref={liveRef}
        args={[undefined, undefined, MAX_BODIES]}
        frustumCulled={false}
        onClick={(event) => {
          event.stopPropagation();
          const index = event.instanceId;
          if (index === undefined) return;
          const id = order.current[index];
          if (id && springs.current.get(id)?.dying !== true) onPick(id);
        }}
      >
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={ghostRef} args={[undefined, undefined, 48]} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshBasicMaterial transparent opacity={0.28} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <points ref={sparkRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(MAX_SPARKS * 3), 3]} />
        </bufferGeometry>
        <pointsMaterial color="#d5e4ff" size={0.018} transparent opacity={0.85} sizeAttenuation depthWrite={false} />
      </points>
    </>
  );
}

function Rig({ selected, bodies }: { selected: string | null; bodies: readonly FieldBody[] }) {
  const controls = useRef<{ target: Vector3; autoRotate: boolean; enabled: boolean; update: () => void }>(null);
  const dragging = useRef(false);
  const flying = useRef(false);
  const home = useMemo(() => new Vector3(), []);
  const focus = useMemo(() => new Vector3(), []);
  const desired = useMemo(() => new Vector3(), []);
  const offset = useMemo(() => new Vector3(0.42, 0.38, 0.72), []);
  const { camera } = useThree();
  const bodiesRef = useRef(bodies);
  const selectedRef = useRef(selected);
  bodiesRef.current = bodies;
  selectedRef.current = selected;

  useFrame((_, dt) => {
    const rig = controls.current;
    if (!rig) return;
    const body = bodiesRef.current.find((row) => row.id === selectedRef.current);
    const step = 1 - Math.exp(-3 * Math.min(dt, 0.05));
    if (body) {
      flying.current = true;
      rig.enabled = false;
      rig.autoRotate = false;
      posOf(body.angle, body.radius, 0, focus);
      rig.target.lerp(focus, step);
      desired.copy(focus).add(offset);
      camera.position.lerp(desired, step);
      camera.lookAt(rig.target);
    } else {
      if (flying.current) {
        flying.current = false;
        rig.target.copy(home);
        rig.enabled = true;
        rig.update();
      }
      rig.autoRotate = !dragging.current;
    }
  });

  return (
    <OrbitControls
      ref={controls as never}
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      autoRotate
      autoRotateSpeed={0.28}
      minDistance={1.15}
      maxDistance={7}
      maxPolarAngle={Math.PI / 2.05}
      onStart={() => { dragging.current = true; }}
      onEnd={() => { dragging.current = false; }}
    />
  );
}

