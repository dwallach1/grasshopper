'use client';

/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- the WebGPU canvas reports status after an async init. */

import { useEffect, useRef, useState } from 'react';

import type { DustFieldMountProps } from './dust-field';

export interface WebGpuDustMountProps extends DustFieldMountProps {
  /** When false the canvas stays empty and the TSL module is not loaded. */
  active: boolean;
}

/**
 * DOM canvas for the flagged TSL path. It is not inside an r3f `<Canvas>`.
 * The scene mounts this instead of `NebulaDust` / `NavDust` when `renderer` is `webgpu`.
 */
export function WebGpuDustMount(props: WebGpuDustMountProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('renderer=webgl2 — TSL compute stays unmounted');

  useEffect(() => {
    if (!props.active) {
      setStatus('renderer=webgl2 — TSL compute stays unmounted');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let dispose = () => {};
    setStatus('starting WebGPURenderer');
    void import('./dust-field')
      .then((mod) => {
        if (cancelled) return null;
        return mod.mountDustField(canvas, props);
      })
      .then((handle) => {
        if (handle === null || cancelled) {
          handle?.dispose();
          return;
        }
        dispose = handle.dispose;
        setStatus(`backend: ${handle.backend} — WebGPURenderer + TSL`);
      })
      .catch((error) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : 'WebGPU compute failed';
        setStatus(message);
      });
    return () => {
      cancelled = true;
      dispose();
    };
  }, [
    props.active,
    props.assemble,
    props.background,
    props.color,
    props.count,
    props.emissive,
    props.mode,
    props.reducedMotion,
    props.size,
    props.speed,
    props.spread,
    props.targets,
  ]);

  return (
    <figure className="webgpu-mount">
      {props.active ? <canvas ref={canvasRef} width={640} height={280} /> : null}
      <figcaption>{status}</figcaption>
    </figure>
  );
}
