import { describe, expect, it } from 'vitest';
import { BlendedLipSync } from '../src/blended-lip-sync';
import type { LipSyncSource } from '../src/driver';
import type { AvatarFrame } from '../src/frame';

function stubSource(frame: Partial<AvatarFrame>, disposed: { count: number }): LipSyncSource {
  return {
    sample: () => frame,
    dispose: () => {
      disposed.count += 1;
    },
  };
}

describe('BlendedLipSync', () => {
  it('при полной громкости форма рта берётся из меток', () => {
    const disposed = { count: 0 };
    const blended = new BlendedLipSync(
      stubSource({ mouthOpen: 0.8, mouthWidth: 0.4, jaw: 0.7, speaking: true }, disposed),
      stubSource({ mouthOpen: 1, speaking: true }, disposed),
    );

    const frame = blended.sample(0);
    expect(frame.mouthOpen ?? 0).toBeCloseTo(0.8, 5);
    expect(frame.mouthWidth ?? 0).toBeCloseTo(0.4, 5);
    expect(frame.jaw ?? 0).toBeCloseTo(0.7, 5);
    expect(frame.speaking).toBe(true);
  });

  it('тишина по громкости прикрывает рот, даже если метка говорит «открыто»', () => {
    const disposed = { count: 0 };
    const blended = new BlendedLipSync(
      stubSource({ mouthOpen: 1, mouthWidth: 0.5, jaw: 1, speaking: true }, disposed),
      stubSource({ mouthOpen: 0, speaking: false }, disposed),
    );

    const frame = blended.sample(0);
    expect(frame.mouthOpen ?? 1).toBeCloseTo(0.45, 5);
    expect(frame.jaw ?? 1).toBeCloseTo(0.5, 5);
  });

  it('половинная громкость даёт промежуточное открытие', () => {
    const disposed = { count: 0 };
    const blended = new BlendedLipSync(
      stubSource({ mouthOpen: 1, mouthWidth: 1, jaw: 1, speaking: true }, disposed),
      stubSource({ mouthOpen: 0.5, speaking: true }, disposed),
    );

    const frame = blended.sample(0);
    expect(frame.mouthOpen ?? 0).toBeCloseTo(0.725, 5);
  });

  it('значения не выходят за пределы 0..1', () => {
    const disposed = { count: 0 };
    const blended = new BlendedLipSync(
      stubSource({ mouthOpen: 1, mouthWidth: 1, jaw: 1, speaking: true }, disposed),
      stubSource({ mouthOpen: 1, speaking: true }, disposed),
    );

    const frame = blended.sample(0);
    for (const key of ['mouthOpen', 'mouthWidth', 'jaw'] as const) {
      const value = frame[key] ?? 0;
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('dispose освобождает оба источника', () => {
    const disposed = { count: 0 };
    const blended = new BlendedLipSync(stubSource({}, disposed), stubSource({}, disposed));

    blended.dispose();
    expect(disposed.count).toBe(2);
  });
});
