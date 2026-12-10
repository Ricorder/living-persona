import type { SpeechCue } from '@lp/contracts';
import type { LipSyncSource } from './driver';
import type { AvatarFrame } from './frame';
import { clamp01, SHAPE_PARAMS } from './frame';

const FADE_MS = 38;
const SILENT = SHAPE_PARAMS.SIL;

function findCue(cues: readonly SpeechCue[], offsetMs: number): SpeechCue | null {
  let low = 0;
  let high = cues.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const cue = cues[mid];
    if (!cue) break;
    if (offsetMs < cue.startMs) high = mid - 1;
    else if (offsetMs >= cue.endMs) low = mid + 1;
    else return cue;
  }
  return null;
}

export class CueLipSync implements LipSyncSource {
  private readonly cues: readonly SpeechCue[];
  private readonly startedAtMs: number;

  constructor(cues: readonly SpeechCue[], startedAtMs: number) {
    this.cues = cues;
    this.startedAtMs = startedAtMs;
  }

  sample(nowMs: number): Partial<AvatarFrame> {
    const offset = nowMs - this.startedAtMs;
    const cue = findCue(this.cues, offset);

    if (!cue) {
      return {
        mouthOpen: SILENT.open,
        mouthWidth: SILENT.width,
        jaw: 0,
        speaking: false,
      };
    }

    const target = SHAPE_PARAMS[cue.shape];
    const fadeIn = clamp01((offset - cue.startMs) / FADE_MS);
    const fadeOut = clamp01((cue.endMs - offset) / FADE_MS);
    const mix = Math.min(fadeIn, fadeOut, 1);

    return {
      mouthOpen: SILENT.open + (target.open - SILENT.open) * mix,
      mouthWidth: SILENT.width + (target.width - SILENT.width) * mix,
      jaw: target.open * mix * 0.9,
      speaking: true,
    };
  }

  dispose(): void {
    /* состояний, требующих освобождения, нет */
  }
}
