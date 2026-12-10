import { z } from 'zod';

export const SpeechRequestSchema = z.object({
  text: z.string().min(1),
  voice: z.string(),
  rate: z.number().min(80).max(260),
  pitch: z.number().min(40).max(160),
});

export type SpeechRequest = z.infer<typeof SpeechRequestSchema>;

export const MouthShapeSchema = z.enum(['SIL', 'A', 'E', 'I', 'O', 'U', 'M']);

export type MouthShape = z.infer<typeof MouthShapeSchema>;

export const SpeechCueSchema = z.object({
  startMs: z.number(),
  endMs: z.number(),
  shape: MouthShapeSchema,
});

export type SpeechCue = z.infer<typeof SpeechCueSchema>;

export const SpeechResultSchema = z.object({
  durationMs: z.number().int(),
  sampleRate: z.number().int(),
  cues: z.array(SpeechCueSchema),
});

export type SpeechResult = z.infer<typeof SpeechResultSchema>;

export const SPEECH_HEADER = 'x-speech-result';
export const MAX_SPEECH_CHARS = 1200;
