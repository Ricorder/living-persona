import { z } from 'zod';

export const ChatRoleSchema = z.enum(['user', 'character']);

export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const MessageKindSchema = z.enum(['text', 'story', 'news', 'note']);

export type MessageKind = z.infer<typeof MessageKindSchema>;

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: ChatRoleSchema,
  kind: MessageKindSchema,
  content: z.string(),
  createdAt: z.number().int(),
  meta: z.record(z.string(), z.unknown()).nullable(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatRequestSchema = z.object({
  personaSlug: z.string(),
  // История живёт на сервере в базе, поэтому клиент присылает только новую реплику:
  // два места правды расходятся неизбежно, и в прототипе их быть не должно.
  message: z.string(),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const RetrievalModeSchema = z.enum(['vector', 'lexical', 'off']);

export type RetrievalMode = z.infer<typeof RetrievalModeSchema>;

export const RetrievalReportSchema = z.object({
  mode: RetrievalModeSchema,
  entries: z.number().int().min(0),
});

export type RetrievalReport = z.infer<typeof RetrievalReportSchema>;

export const MoodReportSchema = z.object({
  label: z.string(),
  valence: z.number(),
  arousal: z.number(),
  cause: z.string(),
  emotion: z.enum(['neutral', 'joy', 'thought', 'surprise', 'stern', 'sorrow']),
});

export type MoodReport = z.infer<typeof MoodReportSchema>;

export const ChatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('meta'),
    personaSlug: z.string(),
    model: z.string(),
    retrieval: RetrievalReportSchema,
    mood: MoodReportSchema,
    signals: z.array(z.string()),
    topics: z.array(z.string()),
  }),
  // Событие жизни или продвижение истории: они происходят на сервере до генерации
  // ответа, и без отдельного события клиент увидел бы их только после перезагрузки.
  z.object({
    type: z.literal('note'),
    kind: z.enum(['story', 'note']),
    title: z.string().nullable(),
    content: z.string(),
  }),
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({
    type: z.literal('done'),
    content: z.string(),
    tokens: z.number().int().nullable(),
    durationMs: z.number().int(),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

export type ChatStreamEvent = z.infer<typeof ChatStreamEventSchema>;

export const MAX_HISTORY_MESSAGES = 24;
export const MAX_USER_INPUT_CHARS = 2000;
