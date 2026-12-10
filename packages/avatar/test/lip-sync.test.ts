import { describe, expect, it } from 'vitest';
import { AmplitudeLipSync } from '../src/amplitude-lip-sync';
import type { AvatarFrame } from '../src/frame';

interface StubAnalyser {
  fftSize: number;
  amplitude: number;
  disconnected: number;
  getFloatTimeDomainData(target: Float32Array<ArrayBuffer>): void;
  disconnect(): void;
}

function createStubAnalyser(amplitude: number): StubAnalyser {
  const stub: StubAnalyser = {
    fftSize: 1024,
    amplitude,
    disconnected: 0,
    getFloatTimeDomainData(target) {
      for (let i = 0; i < target.length; i += 1) {
        // Синусоида заданной амплитуды: её RMS равен amplitude / sqrt(2).
        target[i] = Math.sin((i / target.length) * Math.PI * 8) * stub.amplitude;
      }
    },
    disconnect() {
      stub.disconnected += 1;
    },
  };
  return stub;
}

function settle(driver: AmplitudeLipSync, amplitude: number, frames = 40): Partial<AvatarFrame> {
  const stub = (driver as unknown as { analyser: StubAnalyser }).analyser;
  stub.amplitude = amplitude;
  let last: Partial<AvatarFrame> = {};
  for (let i = 0; i < frames; i += 1) {
    last = driver.sample(i * 16);
  }
  return last;
}

describe('AmplitudeLipSync', () => {
  it('на тишине держит рот закрытым', () => {
    const driver = new AmplitudeLipSync(createStubAnalyser(0) as unknown as AnalyserNode);
    const frame = settle(driver, 0);

    expect(frame.mouthOpen ?? 1).toBeLessThan(0.02);
    expect(frame.speaking).toBe(false);
  });

  it('на громкой речи открывает рот почти полностью', () => {
    const driver = new AmplitudeLipSync(createStubAnalyser(0) as unknown as AnalyserNode);
    const frame = settle(driver, 0.3);

    expect(frame.mouthOpen ?? 0).toBeGreaterThan(0.8);
    expect(frame.speaking).toBe(true);
    expect(frame.jaw ?? 0).toBeGreaterThan(0.7);
  });

  it('работает и с очень тихим синтезатором благодаря нормировке по пику', () => {
    const driver = new AmplitudeLipSync(createStubAnalyser(0) as unknown as AnalyserNode);
    const frame = settle(driver, 0.01);

    // При абсолютном пороге 0.012 такой сигнал (RMS ≈ 0.007) дал бы ноль — рот бы не открылся.
    expect(frame.mouthOpen ?? 0).toBeGreaterThan(0.35);
    expect(frame.speaking).toBe(true);
  });

  it('различает тихий и громкий фрагмент внутри одной реплики', () => {
    const driver = new AmplitudeLipSync(createStubAnalyser(0) as unknown as AnalyserNode);
    settle(driver, 0.3, 40);

    const loud = settle(driver, 0.3, 4);
    const quiet = settle(driver, 0.06, 12);

    expect(quiet.mouthOpen ?? 0).toBeLessThan(loud.mouthOpen ?? 0);
  });

  it('после dispose больше не управляет ртом', () => {
    const stub = createStubAnalyser(0.3);
    const driver = new AmplitudeLipSync(stub as unknown as AnalyserNode);
    settle(driver, 0.3);

    driver.dispose();
    const frame = driver.sample(1000);

    expect(frame.speaking).toBe(false);
    expect(stub.disconnected).toBe(1);
  });

  it('все значения кадра остаются в допустимых пределах', () => {
    const driver = new AmplitudeLipSync(createStubAnalyser(0) as unknown as AnalyserNode);
    for (const amplitude of [0, 0.001, 0.05, 0.3, 1]) {
      const frame = settle(driver, amplitude, 20);
      for (const key of ['mouthOpen', 'mouthWidth', 'jaw'] as const) {
        const value = frame[key] ?? 0;
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });
});
