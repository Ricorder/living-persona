export { AmplitudeLipSync } from './amplitude-lip-sync';
export { BlendedLipSync } from './blended-lip-sync';
export { CueLipSync } from './cue-lip-sync';
export type { LipSyncSource, LipSyncSourceOptions } from './driver';
export { DEFAULT_LIPSYNC_OPTIONS, resolveOptions } from './driver';
export type { AvatarFrame } from './frame';
export {
  blendFrame,
  clamp01,
  clampRange,
  createIdleFrame,
  lerp,
  SHAPE_PARAMS,
} from './frame';
export { IdleMotion } from './idle-motion';
export { buildCuesFromText } from './text-cues';
export { isSpeakable, shapeForChar, weightForShape } from './visemes';
