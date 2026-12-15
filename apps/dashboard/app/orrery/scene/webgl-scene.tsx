'use client';

import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { AgXToneMapping } from 'three';

import type { LadderLevel, OrreryRenderer, OrreryWorld, RenderTier } from '../../../lib/orrery';
import { IPHONE_BUDGET } from '../../../lib/orrery';
import type { BooksStewardSlug } from '../../../lib/steward-books';

import type { SceneLabel } from './labels';
import { SkyContent } from './sky-content';

type WebProps = {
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
  renderer: OrreryRenderer;
  labels: readonly SceneLabel[];
  onSelect: (id: string) => void;
  onRegress: (regressed: boolean) => void;
  onFlat: () => void;
};

export function WebGLSky(props: WebProps) {
  const labelRefs = useRef(new Map<string, HTMLButtonElement>());
  const cap = props.tier === 'ultra' ? IPHONE_BUDGET.maxDpr : IPHONE_BUDGET.regressDpr;
  return (
    <>
      <Canvas
        dpr={props.tier === 'low' ? [1, 1.25] : [1, cap]}
        frameloop={props.reduced ? 'demand' : 'always'}
        camera={{ position: [0.2, 7.2, 18], fov: 30, near: 0.08, far: 90 }}
        onCreated={({ gl }) => {
          gl.toneMapping = AgXToneMapping;
          gl.toneMappingExposure = 1.08;
        }}
        gl={props.renderer === 'webgpu' ? (canvasProps) => mountWebGPU(canvasProps.canvas, props.onFlat) : {
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        }}
      >
        <PerformanceMonitor
          onDecline={() => props.onRegress(true)}
          onFallback={() => props.onRegress(true)}
          onIncline={() => props.onRegress(false)}
        />
        <Demand token={`${props.level}:${props.distance}:${props.selectedId ?? ''}:${props.view}`} />
        <SkyContent
          world={props.world}
          level={props.level}
          distance={props.distance}
          azimuth={props.azimuth}
          polar={props.polar}
          focus={props.focus}
          selectedId={props.selectedId}
          view={props.view}
          showGhosts={props.showGhosts}
          reduced={props.reduced}
          tier={props.tier}
          labels={props.labels}
          labelRefs={labelRefs}
          onSelect={props.onSelect}
        />
      </Canvas>
      <div className="orrery-labels">
        {props.labels.filter((label) => !label.id.startsWith('system:')).map((label) => (
          <button
            key={label.id}
            type="button"
            ref={(node) => {
              if (node) labelRefs.current.set(label.id, node);
              else labelRefs.current.delete(label.id);
            }}
            className={`orrery-label${label.id.startsWith('system:') ? ' is-system' : ''}${label.text.includes('NO SIGNAL') ? ' is-missing' : ''}`}
            onClick={() => {
              if (!label.id.startsWith('system:')) props.onSelect(label.id);
            }}
          >
            <span className="orrery-leader" aria-hidden="true" />
            {label.text}
          </button>
        ))}
      </div>
    </>
  );
}

function Demand({ token }: { token: string }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    invalidate();
  }, [invalidate, token]);
  return null;
}

async function mountWebGPU(canvas: EventTarget, onFlat: () => void) {
  try {
    const webgpu = await import('three/webgpu');
    const renderer = new webgpu.WebGPURenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    await renderer.init();
    return renderer;
  } catch {
    onFlat();
    const { WebGLRenderer } = await import('three');
    // SAFETY: the dashboard canvas is an HTMLCanvasElement. r3f's canvas prop also names a local OffscreenCanvas.
    const element = canvas instanceof HTMLCanvasElement ? canvas : null;
    if (!element) throw new Error('orrery webgpu fallback has no canvas');
    return new WebGLRenderer({
      canvas: element,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
  }
}
