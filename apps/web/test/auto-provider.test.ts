import { afterEach, describe, expect, it } from 'vitest';
import {
  AutoChatProvider,
  resetBackendDecision,
  resolveChatBackend,
} from '../src/shared/ai/auto-provider';
import type {
  ChatCompletionRequest,
  ChatProvider,
  ProviderHealth,
} from '../src/shared/ai/chat-provider.types';
import { createChatProvider } from '../src/shared/ai/index';
import { OllamaChatProvider } from '../src/shared/ai/ollama-provider';
import { ReplayChatProvider } from '../src/shared/ai/replay-provider';
import { getServerEnv, resetServerEnvCache, type ServerEnv } from '../src/shared/config/env';

class FakeModelProvider implements ChatProvider {
  readonly id = 'fake';
  readonly model = 'fake-model';
  probes = 0;

  constructor(private available: boolean) {}

  async *stream(): AsyncIterable<{ text: string; tokens?: number | null }> {
    if (!this.available) throw new Error('модель не отвечает');
    yield { text: 'живой ответ из модели' };
    yield { text: '', tokens: 4 };
  }

  async health(): Promise<ProviderHealth> {
    this.probes += 1;
    return this.available
      ? { ok: true, detail: 'модель fake-model готова' }
      : { ok: false, detail: 'Ollama недоступна на http://127.0.0.1:11434' };
  }
}

const REQUEST: ChatCompletionRequest = {
  system: 'системный промпт',
  turns: [{ role: 'user', content: 'привет' }],
  maxTokens: 128,
  contextTokens: 8192,
  temperature: 0.8,
  timeoutMs: 5000,
};

function useEnv(provider: 'auto' | 'ollama' | 'replay'): ServerEnv {
  process.env.LLM_PROVIDER = provider;
  resetServerEnvCache();
  resetBackendDecision();
  return getServerEnv();
}

async function collect(provider: ChatProvider): Promise<string> {
  let text = '';
  for await (const chunk of provider.stream(REQUEST)) text += chunk.text;
  return text;
}

afterEach(() => {
  delete process.env.LLM_PROVIDER;
  resetServerEnvCache();
  resetBackendDecision();
});

describe('фабрика провайдеров', () => {
  it('каждому режиму — свой класс', () => {
    expect(createChatProvider(useEnv('replay'))).toBeInstanceOf(ReplayChatProvider);
    expect(createChatProvider(useEnv('ollama'))).toBeInstanceOf(OllamaChatProvider);
    expect(createChatProvider(useEnv('auto'))).toBeInstanceOf(AutoChatProvider);
  });
});

describe('решение о бэкенде', () => {
  it('auto с доступной моделью оставляет модель', async () => {
    const env = useEnv('auto');
    const primary = new FakeModelProvider(true);
    const decision = await resolveChatBackend(env, () => primary.health());

    expect(decision.useReplay).toBe(false);
    expect(decision.detail).toContain('fake-model');
  });

  it('auto с недоступной моделью решает в пользу записей', async () => {
    const env = useEnv('auto');
    const decision = await resolveChatBackend(env, () => new FakeModelProvider(false).health());

    expect(decision.useReplay).toBe(true);
    expect(decision.detail).toContain('отвечаем записями');
  });

  it('явно заданный ollama на записи не переключается', async () => {
    const env = useEnv('ollama');
    const decision = await resolveChatBackend(env, () => new FakeModelProvider(false).health());

    expect(decision.useReplay).toBe(false);
    expect(decision.detail).toContain('LLM_PROVIDER=ollama');
  });

  it('режим replay вообще не пробует модель', async () => {
    const env = useEnv('replay');
    const primary = new FakeModelProvider(true);
    const decision = await resolveChatBackend(env, () => primary.health());

    expect(decision.useReplay).toBe(true);
    expect(primary.probes).toBe(0);
  });

  it('проб кэшируется на время TTL', async () => {
    const env = useEnv('auto');
    const primary = new FakeModelProvider(false);

    await resolveChatBackend(env, () => primary.health());
    await resolveChatBackend(env, () => primary.health());

    expect(primary.probes).toBe(1);
  });
});

describe('auto как провайдер', () => {
  it('с доступной моделью отдаёт её текст', async () => {
    const env = useEnv('auto');
    const provider = new AutoChatProvider(
      new FakeModelProvider(true),
      new ReplayChatProvider({ chunkDelayMs: 0 }),
      env,
      () => new FakeModelProvider(true).health(),
    );

    expect(await collect(provider)).toBe('живой ответ из модели');
  });

  it('с недоступной моделью отдаёт запись вместо падения', async () => {
    const env = useEnv('auto');
    const provider = new AutoChatProvider(
      new FakeModelProvider(false),
      new ReplayChatProvider({ chunkDelayMs: 0 }),
      env,
      () => new FakeModelProvider(false).health(),
    );

    const reply = await collect(provider);
    expect(reply.length).toBeGreaterThan(40);
    expect(provider.model).toBe('записанный набор');
  });

  it('показывает режим до первого запроса: meta-событие не врёт про модель', async () => {
    const env = useEnv('auto');
    const primary = new FakeModelProvider(false);
    // Так ведёт себя прогрев на старте сервера: решение кэшируется на уровне модуля.
    await resolveChatBackend(env, () => primary.health());

    // А маршрут создаёт провайдер заново на каждый запрос.
    const fresh = new AutoChatProvider(
      new FakeModelProvider(false),
      new ReplayChatProvider({ chunkDelayMs: 0 }),
      env,
      () => primary.health(),
    );

    expect(fresh.model).toBe('записанный набор');
  });

  it('health честен: режим переключения виден в тексте', async () => {
    const env = useEnv('auto');
    const provider = new AutoChatProvider(
      new FakeModelProvider(false),
      new ReplayChatProvider({ chunkDelayMs: 0 }),
      env,
      () => new FakeModelProvider(false).health(),
    );

    const health = await provider.health();
    expect(health.ok).toBe(true);
    expect(health.detail).toContain('Ollama недоступна');
    expect(health.detail).toContain('записями');
  });
});
