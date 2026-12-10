import type { LipSyncSource, LipSyncSourceOptions } from './driver';
import { resolveOptions } from './driver';
import type { AvatarFrame } from './frame';
import { clamp01, lerp } from './frame';

export class AmplitudeLipSync implements LipSyncSource {
  private readonly analyser: AnalyserNode;
  private readonly samples: Float32Array<ArrayBuffer>;
  private readonly options: Required<LipSyncSourceOptions>;
  private level = 0;
  private peak: number;
  private lastMs = 0;
  private syllablePhase = 0;
  private disposed = false;

  constructor(analyser: AnalyserNode, options?: LipSyncSourceOptions) {
    this.analyser = analyser;
    this.samples = new Float32Array(analyser.fftSize);
    this.options = resolveOptions(options);
    this.peak = this.options.floorPeak;
  }

  sample(nowMs: number): Partial<AvatarFrame> {
    if (this.disposed) return { speaking: false };

    this.analyser.getFloatTimeDomainData(this.samples);

    let sum = 0;
    for (let i = 0; i < this.samples.length; i += 1) {
      const value = this.samples[i] ?? 0;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / Math.max(1, this.samples.length));

    const deltaMs = this.lastMs === 0 ? 16 : Math.max(1, nowMs - this.lastMs);
    this.lastMs = nowMs;

    const timeConstant = rms > this.level ? this.options.attackMs : this.options.releaseMs;
    this.level = lerp(this.level, rms, 1 - Math.exp(-deltaMs / timeConstant));

    // Порог относительный, а не абсолютный: пик медленно «забывается», поэтому
    // нормировка подстраивается и под тихий, и под громкий синтезатор речи.
    this.peak = Math.max(this.level, this.peak * this.options.peakDecay, this.options.floorPeak);

    const normalized = this.level / this.peak;
    const aboveGate = normalized - this.options.gate;
    const open = clamp01(aboveGate > 0 ? aboveGate * this.options.gain : 0);

    this.syllablePhase += ((deltaMs / 1000) * 5.4 + open * 0.9) * Math.PI * 2;
    const wobble = 0.74 + 0.26 * Math.sin(this.syllablePhase);

    return {
      mouthOpen: open,
      mouthWidth: clamp01((0.34 + 0.66 * (1 - open * 0.75)) * wobble),
      jaw: open * 0.92,
      speaking: open > 0.03,
    };
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.analyser.disconnect();
    } catch {
      /* анализатор уже отключён — не ошибка */
    }
  }
}
