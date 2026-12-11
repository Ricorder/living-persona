import { describe, expect, it } from 'vitest';
import type { ChatCompletionRequest, ChatTurn } from '../src/shared/ai/chat-provider.types';
import { ReplayChatProvider } from '../src/shared/ai/replay-provider';

const provider = new ReplayChatProvider({ chunkDelayMs: 0 });

function request(userTurns: number, slug?: string): ChatCompletionRequest {
  const turns: ChatTurn[] = [];
  for (let index = 0; index < userTurns; index += 1) {
    turns.push({ role: 'user', content: `вопрос ${index + 1}` });
    if (index < userTurns - 1) turns.push({ role: 'character', content: 'реплика' });
  }

  return {
    system: 'системный промпт',
    turns,
    personaSlug: slug,
    maxTokens: 256,
    contextTokens: 8192,
    temperature: 0.8,
    timeoutMs: 5000,
  };
}

async function collect(req: ChatCompletionRequest): Promise<string> {
  let text = '';
  let tokens: number | null = null;

  for await (const chunk of provider.stream(req)) {
    text += chunk.text;
    if (chunk.tokens !== undefined) tokens = chunk.tokens;
  }

  expect(tokens).not.toBeNull();
  return text;
}

describe('режим записей', () => {
  it('отдаёт непустой ответ и считает токены', async () => {
    const reply = await collect(request(1));
    expect(reply.trim().length).toBeGreaterThan(20);
  });

  it('детерминирован: тот же состав истории даёт тот же ответ', async () => {
    expect(await collect(request(2))).toBe(await collect(request(2)));
  });

  it('разный номер реплики даёт разный ответ', async () => {
    expect(await collect(request(1))).not.toBe(await collect(request(2)));
  });

  it('стриминг восстанавливает текст целиком, кусками', async () => {
    const chunks: string[] = [];
    for await (const chunk of provider.stream(request(1, 'gleb-dorohov'))) {
      if (chunk.text.length > 0) chunks.push(chunk.text);
    }

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.join('')).toBe(await collect(request(1, 'gleb-dorohov')));
  });

  it('неизвестный персонаж получает набор по умолчанию', async () => {
    const named = await collect(request(1, 'gleb-dorohov'));
    const unknown = await collect(request(1, 'kogo-net-takogo'));
    expect(unknown).not.toBe(named);
    expect(unknown.length).toBeGreaterThan(20);
  });

  it('health сообщает содержимое набора', async () => {
    const health = await provider.health();
    expect(health.ok).toBe(true);
    expect(health.detail).toContain('реплик');
  });
});
