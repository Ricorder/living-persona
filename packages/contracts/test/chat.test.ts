import { describe, expect, it } from 'vitest';
import {
  ChatMessageSchema,
  ChatRequestSchema,
  ChatStreamEventSchema,
  MAX_USER_INPUT_CHARS,
} from '../src/chat';

describe('контракт чата', () => {
  it('принимает новую реплику: история живёт на сервере, а не в запросе', () => {
    const parsed = ChatRequestSchema.safeParse({
      personaSlug: 'gleb-dorohov',
      message: 'Здравствуй.',
    });
    expect(parsed.success).toBe(true);
  });

  it('отклоняет запрос без сообщения', () => {
    expect(ChatRequestSchema.safeParse({ personaSlug: 'gleb-dorohov' }).success).toBe(false);
  });

  it('различает типы событий потока по полю type', () => {
    expect(ChatStreamEventSchema.safeParse({ type: 'delta', text: 'слово' }).success).toBe(true);
    expect(ChatStreamEventSchema.safeParse({ type: 'nope' }).success).toBe(false);
  });

  it('meta обязано нести настроение и прочитанные сигналы', () => {
    const meta = {
      type: 'meta',
      personaSlug: 'gleb-dorohov',
      model: 'qwen3:4b',
      retrieval: { mode: 'lexical', entries: 3 },
      mood: { label: ' ровен', valence: 0.1, arousal: 0.4, cause: 'ливень', emotion: 'thought' },
      signals: ['interest'],
      topics: ['реставрация'],
    };

    const parsed = ChatStreamEventSchema.safeParse(meta);
    expect(parsed.success).toBe(true);
  });

  it('событие done требует числовую длительность', () => {
    expect(
      ChatStreamEventSchema.safeParse({
        type: 'done',
        content: 'ответ',
        tokens: null,
        durationMs: 1200,
      }).success,
    ).toBe(true);
    expect(
      ChatStreamEventSchema.safeParse({
        type: 'done',
        content: 'ответ',
        tokens: null,
        durationMs: 'много',
      }).success,
    ).toBe(false);
  });

  it('сообщение обязано иметь тип: реплика, история, новость или отметка', () => {
    const base = { id: 'a', role: 'character', content: 'текст', createdAt: 1, meta: null };
    expect(ChatMessageSchema.safeParse(base).success).toBe(false);
    expect(ChatMessageSchema.safeParse({ ...base, kind: 'story' }).success).toBe(true);
    expect(ChatMessageSchema.safeParse({ ...base, kind: 'unknown' }).success).toBe(false);
  });

  it('лимит ввода задан и он разумный', () => {
    expect(MAX_USER_INPUT_CHARS).toBeGreaterThan(200);
    expect(MAX_USER_INPUT_CHARS).toBeLessThan(10_000);
  });
});
