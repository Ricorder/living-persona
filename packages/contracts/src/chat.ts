import { z } from 'zod';

export const ChatRoleSchema = z.enum(['user', 'character']);

export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: ChatRoleSchema,
  content: z.string(),
  createdAt: z.number().int(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatRequestSchema = z.object({
  characterSlug: z.string(),
  messages: z.array(
    z.object({
      role: ChatRoleSchema,
      content: z.string(),
    }),
  ),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const RetrievalModeSchema = z.enum(['vector', 'lexical', 'off']);

export type RetrievalMode = z.infer<typeof RetrievalModeSchema>;

export const RetrievalReportSchema = z.object({
  mode: RetrievalModeSchema,
  facts: z.number().int().min(0),
});

export type RetrievalReport = z.infer<typeof RetrievalReportSchema>;

export const ChatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('meta'),
    characterSlug: z.string(),
    model: z.string(),
    retrieval: RetrievalReportSchema,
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
