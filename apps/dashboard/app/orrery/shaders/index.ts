export { HorizonBus, createHorizonBus, useHorizonBus } from './horizon-bus';
export type { HorizonBus as HorizonBusState, HorizonLensRing } from './horizon-bus';
export { OrreryRendererProvider, useOrreryRenderer } from './renderer';
export { TruthLayer, useTruthState } from './truth';
export type { TruthState } from './truth';
export { useReducedMotion } from './reduced-motion';
export { FrameStats } from './frame-stats';
export type { FrameStatsProps } from './frame-stats';

export { GlassBody } from './bodies/glass-body';
export type { GlassBodyProps } from './bodies/glass-body';
export { StarBody, AtmosphereShell } from './bodies/star-body';
export type { StarBodyProps, AtmosphereShellProps } from './bodies/star-body';
export { EventHorizon } from './bodies/event-horizon';
export type { EventHorizonProps, HorizonAlert } from './bodies/event-horizon';
export { CometBody } from './bodies/comet-body';
export type { CometBodyProps } from './bodies/comet-body';
export { ReactorDial } from './bodies/reactor-dial';
export type { ReactorDialProps } from './bodies/reactor-dial';
export { NoSignalPlate } from './bodies/no-signal-plate';
export type { NoSignalPlateProps } from './bodies/no-signal-plate';
export { BackdropPoints } from './bodies/backdrop-points';
export type { BackdropPointsProps } from './bodies/backdrop-points';

export { EmberTrails } from './particles/ember-trails';
export type { EmberTrailsProps, EmberSource } from './particles/ember-trails';
export { MemorySky } from './particles/memory-sky';
export type { MemorySkyProps, MemoryStarDatum } from './particles/memory-sky';
export { NavDust } from './particles/nav-dust';
export type { NavDustProps } from './particles/nav-dust';
export { NebulaDust } from './particles/nebula-dust';
export type { NebulaDustProps } from './particles/nebula-dust';

export { createStarMaterial, createAtmosphereMaterial } from './materials/star';
export { createHorizonMaterial } from './materials/horizon';
export { createCometTailMaterial } from './materials/comet';
export { createReactorMaterial } from './materials/reactor';
export { createNoSignalMaterial } from './materials/no-signal';
export { createMemoryMaterial } from './materials/memory';

export {
  ORRERY_PALETTE,
  ORRERY_MOTION,
  ORRERY_BUDGET,
  DEFAULT_ORRERY_RENDERER,
} from './tokens';
export type { OrreryPaletteToken, OrreryRendererKind } from './tokens';

export {
  emberVisible,
  horizonAlert,
  memoryBrightness,
  outcomeFill,
  outcomeDirection,
  breathePeriod,
  breatheSample,
  sampleCubicBezier,
  clampCount,
  particleCeiling,
  fitParticleGrid,
  textureByteCount,
  fitTextureEdge,
  mulberry32,
  reducedMotionActive,
} from './signals';
export type { BookOutcome, StarFill, MoveDirection, ParticleGrid } from './signals';
export { stampAngles } from './angle-stamp';
export type { AngleDepth } from './angle-stamp';
export { sampleGlyphPoints } from './glyph-sample';
export type { GlyphSample, LumaGrid } from './glyph-sample';
export { parseHexColor, hexChannels } from './color';
