import type { Camera, Scene } from 'three';

declare module 'three/webgpu' {
  export class WebGPURenderer {
    constructor(parameters?: {
      canvas?: EventTarget;
      antialias?: boolean;
      alpha?: boolean;
      powerPreference?: 'high-performance' | 'low-power' | 'default';
    });
    init(): Promise<void>;
    render(scene: Scene, camera: Camera): void;
    compute(computeNodes: unknown, dispatchSize?: number | number[]): Promise<void> | undefined;
    computeAsync(computeNodes: unknown, dispatchSize?: number | number[]): Promise<void>;
    setPixelRatio(value: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    dispose(): void;
    domElement: HTMLCanvasElement;
  }
}
