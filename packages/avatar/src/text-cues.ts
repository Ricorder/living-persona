import type { SpeechCue } from '@lp/contracts';
import { mergeRuns, shapeForChar, weightForShape } from './visemes';

const MIN_CUE_MS = 42;
const MAX_CUE_MS = 240;

export function buildCuesFromText(text: string, durationMs: number): SpeechCue[] {
  const shapes = mergeRuns([...text].map(shapeForChar));
  const totalWeight = shapes.reduce((sum, shape) => sum + weightForShape(shape), 0);

  if (shapes.length === 0 || totalWeight <= 0 || durationMs <= 0) return [];

  const cues: SpeechCue[] = [];
  let cursor = 0;

  for (const shape of shapes) {
    const raw = (durationMs * weightForShape(shape)) / totalWeight;
    const span = Math.min(MAX_CUE_MS, Math.max(MIN_CUE_MS, raw));
    const start = cursor;
    cursor += span;
    if (start >= durationMs) break;
    cues.push({
      startMs: start,
      endMs: Math.min(cursor, durationMs),
      shape,
    });
  }

  return cues;
}
