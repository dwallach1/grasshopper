import { fitTextureEdge, textureByteCount } from './signals';
import { ORRERY_BUDGET } from './tokens';

export interface GlyphRaster {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** Alpha 0..1, row-major. Ink for the dust targets. */
  luma: Float32Array;
  bytes: number;
}

/**
 * Raster a single line into a canvas no larger than the 2k texture edge.
 * Returns null when the label is empty or the canvas cannot be read.
 * Called from effects, never at module load.
 */
export function rasterizeLabel(
  label: string,
  font: string,
  requestedWidth: number,
  requestedHeight: number,
  fill: string,
): GlyphRaster | null {
  if (label.trim().length === 0) return null;
  const fitted = fitTextureEdge(requestedWidth, requestedHeight, ORRERY_BUDGET.textureEdge);
  if (fitted.width === 0 || fitted.height === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = fitted.width;
  canvas.height = fitted.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) return null;
  context.clearRect(0, 0, fitted.width, fitted.height);
  context.fillStyle = fill;
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, fitted.width / 2, fitted.height / 2, fitted.width * 0.92);
  const pixels = context.getImageData(0, 0, fitted.width, fitted.height).data;
  const luma = new Float32Array(fitted.width * fitted.height);
  for (let i = 0; i < luma.length; i += 1) {
    luma[i] = (pixels[i * 4 + 3] ?? 0) / 255;
  }
  return {
    canvas,
    width: fitted.width,
    height: fitted.height,
    luma,
    bytes: textureByteCount(fitted.width, fitted.height, 4),
  };
}
