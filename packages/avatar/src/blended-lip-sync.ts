import type { LipSyncSource } from './driver';
import type { AvatarFrame } from './frame';
import { clamp01 } from './frame';

// Форма рта берётся из меток артикуляции (какой звук произносится), а громкость
// звука модулирует интенсивность: так паузы действительно закрывают рот, даже если
// метки слегка разъехались с аудио, а ударные слоги открывают его шире.
export class BlendedLipSync implements LipSyncSource {
  private readonly shape: LipSyncSource;
  private readonly intensity: LipSyncSource;

  constructor(shape: LipSyncSource, intensity: LipSyncSource) {
    this.shape = shape;
    this.intensity = intensity;
  }

  sample(nowMs: number): Partial<AvatarFrame> {
    const cue = this.shape.sample(nowMs);
    const amplitude = this.intensity.sample(nowMs);

    const cueOpen = cue.mouthOpen ?? 0;
    const cueWidth = cue.mouthWidth ?? 0.5;
    const cueJaw = cue.jaw ?? 0;
    const level = amplitude.mouthOpen ?? 0;

    return {
      mouthOpen: clamp01(cueOpen * (0.45 + 0.55 * level)),
      mouthWidth: clamp01(cueWidth * (0.85 + 0.15 * level)),
      jaw: clamp01(cueJaw * (0.5 + 0.5 * level)),
      speaking: Boolean(cue.speaking) || Boolean(amplitude.speaking),
    };
  }

  dispose(): void {
    this.shape.dispose();
    this.intensity.dispose();
  }
}
