/**
 * iPhone 13 budget from the Orrery bible.
 * Ultra is WebGPU and only runs when the caller sets the flag.
 * High is the WebGL2 default. Low is a static render. Flat is the 2D fallback.
 */

export type RenderTier = 'ultra' | 'high' | 'low' | 'flat';
export type OrreryRenderer = 'webgl2' | 'webgpu' | 'flat';
export type OrreryView = 'sky' | 'mind' | 'compare';

export const IPHONE_BUDGET = {
  targetFps: 60,
  floorFps: 30,
  maxDpr: 2,
  regressDpr: 1.5,
  maxDrawCalls: 120,
  homeDrawCalls: 40,
  mindDrawCalls: 25,
  maxParticlesWebGPU: 150_000,
  maxParticlesWebGL2: 30_000,
  nebulaParticlesWebGPU: 40_000,
  nebulaParticlesWebGL2: 8_000,
  maxEmberParticles: 4_000,
  maxGhosts: 200,
  maxTextureBytes: 80 * 1024 * 1024,
  maxJsHeapBytes: 120 * 1024 * 1024,
  maxHtmlLabels: 16,
  maxPlanetLabels: 8,
  maxPlanets: 160,
  maxMemory: 400,
  hatchTexturePx: 64,
} as const;

/**
 * Home scene draw list. Each entry is one mesh.
 * Optional meshes unmount when they have nothing to say, so the live count is lower.
 */
export const HOME_DRAW_IDS = [
  'stars',
  'horizons',
  'planets-solid',
  'planets-hollow',
  'planets-nosignal',
  'ratchet-rings',
  'split-rings',
  'earnings-moons',
  'embers',
  'memory',
  'cash-dust',
  'deployment',
  'ghosts',
  'fill-sparks',
] as const;

export type HomeDrawId = (typeof HOME_DRAW_IDS)[number];

export const MIND_DRAW_IDS = ['nebula-cores', 'nebula-remnants', 'nebula-paper', 'nebula-filaments'] as const;

export function renderTier(
  renderer: OrreryRenderer,
  webgl2: boolean,
  reducedMotion: boolean,
  regressed: boolean,
): RenderTier {
  if (renderer === 'flat' || !webgl2) return 'flat';
  if (reducedMotion || regressed) return 'low';
  if (renderer === 'webgpu') return 'ultra';
  return 'high';
}

export function dprCap(tier: RenderTier, deviceDpr: number): number {
  const device = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  if (tier === 'flat') return 1;
  if (tier === 'low') return Math.min(device, 1);
  if (tier === 'ultra') return Math.min(device, IPHONE_BUDGET.maxDpr);
  return Math.min(device, IPHONE_BUDGET.regressDpr);
}

export function particleCap(tier: RenderTier, role: 'nebula' | 'ember' | 'home'): number {
  if (tier === 'flat' || tier === 'low') return 0;
  if (role === 'ember') return IPHONE_BUDGET.maxEmberParticles;
  if (role === 'nebula') {
    return tier === 'ultra' ? IPHONE_BUDGET.nebulaParticlesWebGPU : IPHONE_BUDGET.nebulaParticlesWebGL2;
  }
  return tier === 'ultra' ? IPHONE_BUDGET.maxParticlesWebGPU : IPHONE_BUDGET.maxParticlesWebGL2;
}

export function drawCallCeiling(view: OrreryView): number {
  if (view === 'mind') return IPHONE_BUDGET.mindDrawCalls;
  if (view === 'compare') return IPHONE_BUDGET.maxDrawCalls;
  return IPHONE_BUDGET.homeDrawCalls;
}

/** Hatch is the only texture the engine allocates. It stays far under 80MB and under 2k. */
export function textureBytes(): number {
  const px = IPHONE_BUDGET.hatchTexturePx;
  return px * px * 4;
}
