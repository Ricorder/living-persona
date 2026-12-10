import type { AvatarFrame } from './frame';

export interface LipSyncSource {
  sample(nowMs: number): Partial<AvatarFrame>;
  dispose(): void;
}

export interface LipSyncSourceOptions {
  attackMs?: number;
  releaseMs?: number;
  gate?: number;
  gain?: number;
  peakDecay?: number;
  floorPeak?: number;
}

// Пороги заданы относительно собственного пика сигнала, а не в абсолютных единицах:
// громкость у разных синтезаторов речи отличается в разы, и абсолютный порог
// приходилось бы подбирать под каждого поставщика.
export const DEFAULT_LIPSYNC_OPTIONS = {
  attackMs: 40,
  releaseMs: 140,
  gate: 0.02,
  gain: 1.35,
  peakDecay: 0.995,
  floorPeak: 0.02,
} as const;

export function resolveOptions(options?: LipSyncSourceOptions): Required<LipSyncSourceOptions> {
  return { ...DEFAULT_LIPSYNC_OPTIONS, ...options };
}
