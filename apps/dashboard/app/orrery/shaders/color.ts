import { Color } from 'three';

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Accepts a bible hex. Anything else is missing, not black. */
export function parseHexColor(hex: string, target: Color): boolean {
  if (!HEX.test(hex)) return false;
  target.set(hex);
  return true;
}

export function hexChannels(hex: string): { r: number; g: number; b: number } | null {
  if (!HEX.test(hex)) return null;
  return {
    r: Number.parseInt(hex.slice(1, 3), 16) / 255,
    g: Number.parseInt(hex.slice(3, 5), 16) / 255,
    b: Number.parseInt(hex.slice(5, 7), 16) / 255,
  };
}
