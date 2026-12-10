import type { AvatarFrame } from './frame';
import { clamp01, clampRange } from './frame';

interface IdleMotionState {
  nextBlinkAtMs: number;
  blinkStartedAtMs: number | null;
  nextSaccadeAtMs: number;
  gazeX: number;
  gazeY: number;
}

const BLINK_MIN_MS = 2200;
const BLINK_SPREAD_MS = 4200;
const BLINK_DURATION_MS = 150;
const SACCADE_MIN_MS = 700;
const SACCADE_SPREAD_MS = 2100;

function nextAt(nowMs: number, min: number, spread: number): number {
  return nowMs + min + Math.random() * spread;
}

function blinkEnvelope(elapsedMs: number): number {
  const half = BLINK_DURATION_MS / 2;
  if (elapsedMs < 0 || elapsedMs > BLINK_DURATION_MS) return 0;
  return elapsedMs < half ? elapsedMs / half : 1 - (elapsedMs - half) / half;
}

export class IdleMotion {
  private readonly state: IdleMotionState;

  constructor(nowMs = 0) {
    this.state = {
      nextBlinkAtMs: nextAt(nowMs, BLINK_MIN_MS, BLINK_SPREAD_MS),
      blinkStartedAtMs: null,
      nextSaccadeAtMs: nextAt(nowMs, SACCADE_MIN_MS, SACCADE_SPREAD_MS),
      gazeX: 0,
      gazeY: 0,
    };
  }

  sample(nowMs: number, speaking: boolean): Partial<AvatarFrame> {
    const { state } = this;

    if (state.blinkStartedAtMs === null && nowMs >= state.nextBlinkAtMs) {
      state.blinkStartedAtMs = nowMs;
    }

    let blink = 0;
    if (state.blinkStartedAtMs !== null) {
      const elapsed = nowMs - state.blinkStartedAtMs;
      blink = blinkEnvelope(elapsed);
      if (elapsed > BLINK_DURATION_MS) {
        state.blinkStartedAtMs = null;
        state.nextBlinkAtMs = nextAt(nowMs, BLINK_MIN_MS, BLINK_SPREAD_MS);
      }
    }

    if (nowMs >= state.nextSaccadeAtMs) {
      state.gazeX = clampRange(Math.random() * 2 - 1, -1, 1) * 0.45;
      state.gazeY = clampRange(Math.random() * 2 - 1, -1, 1) * 0.3;
      state.nextSaccadeAtMs = nextAt(nowMs, SACCADE_MIN_MS, SACCADE_SPREAD_MS);
    }

    const breath = Math.sin(nowMs / 1650) * 0.5 + Math.sin(nowMs / 640) * 0.16;
    const sway = Math.sin(nowMs / 3900) * 0.5 + Math.sin(nowMs / 1270) * 0.12;

    return {
      blink: clamp01(blink),
      gazeX: state.gazeX,
      gazeY: state.gazeY,
      headBob: speaking ? breath * 1.5 : breath,
      headTilt: speaking ? sway * 1.35 : sway,
    };
  }
}
