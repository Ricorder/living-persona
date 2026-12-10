import type { Emotion, MouthShape } from '@lp/contracts';

export interface AvatarFrame {
  mouthOpen: number;
  mouthWidth: number;
  jaw: number;
  blink: number;
  browLift: number;
  headTilt: number;
  headBob: number;
  gazeX: number;
  gazeY: number;
  speaking: boolean;
  emotion: Emotion;
}

export const SHAPE_PARAMS: Record<MouthShape, { open: number; width: number }> = {
  SIL: { open: 0.04, width: 0.5 },
  A: { open: 1, width: 0.72 },
  E: { open: 0.42, width: 1 },
  I: { open: 0.22, width: 0.94 },
  O: { open: 0.86, width: 0.4 },
  U: { open: 0.5, width: 0.24 },
  M: { open: 0.02, width: 0.56 },
};

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function clampRange(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, ratio: number): number {
  return from + (to - from) * clamp01(ratio);
}

export function createIdleFrame(emotion: Emotion = 'neutral'): AvatarFrame {
  return {
    mouthOpen: SHAPE_PARAMS.SIL.open,
    mouthWidth: SHAPE_PARAMS.SIL.width,
    jaw: 0,
    blink: 0,
    browLift: 0,
    headTilt: 0,
    headBob: 0,
    gazeX: 0,
    gazeY: 0,
    speaking: false,
    emotion,
  };
}

const NUMERIC_FRAME_KEYS = [
  'mouthOpen',
  'mouthWidth',
  'jaw',
  'blink',
  'browLift',
  'headTilt',
  'headBob',
  'gazeX',
  'gazeY',
] as const satisfies readonly (keyof AvatarFrame)[];

export function blendFrame(
  base: AvatarFrame,
  patch: Partial<AvatarFrame>,
  ratio: number,
): AvatarFrame {
  const result: AvatarFrame = { ...base };

  for (const key of NUMERIC_FRAME_KEYS) {
    const next = patch[key];
    if (typeof next === 'number') {
      result[key] = lerp(base[key], next, ratio);
    }
  }

  if (patch.speaking !== undefined) result.speaking = patch.speaking;
  if (patch.emotion !== undefined) result.emotion = patch.emotion;
  return result;
}
