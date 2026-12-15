/**
 * Pure Orrery mapping. The mountable scene is app/orrery/scene/OrreryScene.
 * WS4 passes a parsed desk bundle and, when present, the optional feeds.
 */
export { readOrrery } from './adapter';
export { IPHONE_BUDGET, HOME_DRAW_IDS, MIND_DRAW_IDS, dprCap, drawCallCeiling, particleCap, renderTier, textureBytes } from './budget';
export type { HomeDrawId, OrreryRenderer, OrreryView, RenderTier } from './budget';
export { isDoubleTap, pinchScale, readGesture, DOUBLE_TAP_MS } from './gestures';
export type { GestureReading } from './gestures';
export { readGhosts } from './ghosts';
export {
  HORIZON_RADIUS,
  MEMORY_RADIUS,
  cameraPosition,
  discOffset,
  memoryPoint,
  planetWorld,
  systemOrigin,
} from './layout';
export { readNebula } from './nebula';
export {
  asRatchetStage,
  horizonCue,
  memoryBrightness,
  orbitOmega,
  planetScale,
  ratchetRings,
  ringSignal,
  stepBodySpring,
  stopPlacement,
} from './placement';
export type { HorizonCue, RatchetStage, RingPlan, StopPlacement } from './placement';
export { missingSignal, numberSignal, storedSignal } from './signal';
export type { Signal } from './signal';
export { emptyOrreryExtras, planetCaption, systemCaption } from './types';
export type {
  AgentNarration,
  BookDailyStateRow,
  DailyLetter,
  DecisionCandidateRow,
  DecisionMarkRow,
  DecisionTimelineEvent,
  GhostReport,
  LotDailyMark,
  LotIntradayMark,
  LotRiskState,
  MemoryStar,
  NebulaBody,
  OrreryExtras,
  OrreryPlanet,
  OrrerySystem,
  OrreryWorld,
  PaperRuleDaily,
  PassGhost,
} from './types';
export {
  CAMERA_FLIGHT_MS,
  LADDER_DISTANCE,
  LADDER_LEVELS,
  cameraEase,
  clampDistance,
  distanceAfterPinch,
  distanceAfterWheel,
  distanceForLevel,
  flightDuration,
  flyProgress,
  ladderIndex,
  levelForDistance,
  stepLevel,
} from './zoom';
export type { LadderLevel } from './zoom';
