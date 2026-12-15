'use client';

import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useMemo, useRef, useState } from 'react';
import { Color, InstancedMesh, Object3D } from 'three';

import type { DeskPayload } from '../../lib/ledger-types';
import { mindGraph, paperCurves, type MindNode, type MindTone } from '../../lib/mind-graph';

const TONE: Record<MindTone, string> = {
  up: '#3ee08f',
  down: '#ff6b57',
  flat: '#e2b657',
  open: '#7eb6ff',
};

export function MindCanvas({ desk }: { desk: DeskPayload }) {
  const graph = useMemo(
    () => mindGraph({
      cycles: desk.cycles ?? [],
      tests: desk.tests ?? [],
      lessons: desk.lessons ?? [],
    }),
    [desk],
  );
  const curves = useMemo(() => paperCurves(desk.paper_signals ?? []), [desk.paper_signals]);
  const [picked, setPicked] = useState<string | null>(null);
  const node = graph.nodes.find((row) => row.id === picked) ?? null;
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

  return (
    <div className="mind-stage" data-card-dragger="">
      <Canvas
        dpr={coarse ? [1, 1.15] : [1, 1.5]}
        camera={{ position: [0, 1.4, 2.6], fov: 48, near: 0.1, far: 20 }}
        gl={{ antialias: !coarse, alpha: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#07090d']} />
        <fog attach="fog" args={['#07090d', 3.5, 8]} />
        <MindBodies nodes={graph.nodes} links={graph.links} curves={curves} onPick={setPicked} />
        <OrbitControls enablePan={false} enableDamping autoRotate autoRotateSpeed={0.2} minDistance={1.4} maxDistance={6} />
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <Bloom luminanceThreshold={0.2} mipmapBlur intensity={coarse ? 0.4 : 0.7} />
        </EffectComposer>
      </Canvas>
      <p className="mind-key">Rings are kind, not a score. Lines are ledger links.</p>
      {graph.hidden > 0 ? <p className="mind-key is-far">{graph.hidden} older rows not drawn</p> : null}
      {!curves.length ? <p className="mind-key is-paper">Paper curves not in ledger.</p> : null}
      {node ? (
        <aside className="field-glass mind-glass">
          <button type="button" onClick={() => setPicked(null)}>Close</button>
          <h2>{node.label}</h2>
          <p>{node.detail}</p>
        </aside>
      ) : null}
    </div>
  );
}

function MindBodies({
  nodes,
  links,
  curves,
  onPick,
}: {
  nodes: readonly MindNode[];
  links: readonly { from: string; to: string }[];
  curves: readonly { rule: string; points: { at: number; value: number }[] }[];
  onPick: (id: string) => void;
}) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const order = useRef<string[]>([]);
  const linkPositions = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const array = new Float32Array(Math.max(links.length, 1) * 6);
    links.forEach((link, index) => {
      const from = byId.get(link.from);
      const to = byId.get(link.to);
      if (!from || !to) return;
      array[index * 6] = Math.sin(from.angle) * from.radius;
      array[index * 6 + 1] = 0;
      array[index * 6 + 2] = Math.cos(from.angle) * from.radius;
      array[index * 6 + 3] = Math.sin(to.angle) * to.radius;
      array[index * 6 + 4] = 0;
      array[index * 6 + 5] = Math.cos(to.angle) * to.radius;
    });
    return array;
  }, [links, nodes]);

  useFrame(() => {
    const live = mesh.current;
    if (!live) return;
    order.current = nodes.map((node) => node.id);
    nodes.forEach((node, index) => {
      const scale = node.kind === 'hypothesis' ? 0.045 : node.kind === 'test' ? 0.032 : 0.022;
      dummy.position.set(Math.sin(node.angle) * node.radius, 0, Math.cos(node.angle) * node.radius);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      live.setMatrixAt(index, dummy.matrix);
      color.set(TONE[node.tone]);
      live.setColorAt(index, color);
    });
    live.instanceMatrix.needsUpdate = true;
    if (live.instanceColor) live.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, Math.max(nodes.length, 1)]}
        frustumCulled={false}
        onClick={(event) => {
          event.stopPropagation();
          const index = event.instanceId;
          if (index === undefined) return;
          const id = order.current[index];
          if (id) onPick(id);
        }}
      >
        <sphereGeometry args={[1, 12, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[linkPositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#7eb6ff" transparent opacity={0.4} />
      </lineSegments>
      {curves.map((curve, index) => (
        <PaperCurve key={curve.rule} curve={curve} lane={index} lanes={curves.length} />
      ))}
    </>
  );
}

function PaperCurve({
  curve,
  lane,
  lanes,
}: {
  curve: { rule: string; points: { at: number; value: number }[] };
  lane: number;
  lanes: number;
}) {
  const positions = useMemo(() => {
    const array = new Float32Array(curve.points.length * 3);
    const start = curve.points[0]?.at ?? 0;
    const end = curve.points[curve.points.length - 1]?.at ?? start;
    const span = Math.max(end - start, 1);
    const y = 0.35 + lane * 0.08;
    const z = -1.35 - lane * 0.02;
    curve.points.forEach((point, index) => {
      array[index * 3] = ((point.at - start) / span) * 1.6 - 0.8;
      array[index * 3 + 1] = y + Math.max(-0.4, Math.min(0.4, point.value / 100));
      array[index * 3 + 2] = z;
    });
    return array;
  }, [curve, lane]);
  const last = curve.points[curve.points.length - 1]?.value ?? 0;
  void lanes;
  return (
    <line>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color={last >= 0 ? '#3ee08f' : '#ff6b57'} toneMapped={false} />
    </line>
  );
}
