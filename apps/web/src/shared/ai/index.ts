import type { ServerEnv } from '../config/env';
import { AutoChatProvider } from './auto-provider';
import type { ChatProvider } from './chat-provider.types';
import { OllamaChatProvider } from './ollama-provider';
import { ReplayChatProvider } from './replay-provider';

export { AutoChatProvider, resetBackendDecision, resolveChatBackend } from './auto-provider';
export type {
  ChatCompletionRequest,
  ChatProvider,
  ChatStreamChunk,
  ProviderHealth,
} from './chat-provider.types';
export { ReplayChatProvider } from './replay-provider';

export function createOllamaProvider(env: ServerEnv): OllamaChatProvider {
  return new OllamaChatProvider({
    baseUrl: env.OLLAMA_BASE_URL,
    model: env.OLLAMA_MODEL,
    keepAlive: env.OLLAMA_KEEP_ALIVE,
  });
}

export function createChatProvider(env: ServerEnv): ChatProvider {
  const primary = createOllamaProvider(env);
  const fallback = new ReplayChatProvider({ chunkDelayMs: env.REPLAY_CHUNK_DELAY_MS });

  switch (env.LLM_PROVIDER) {
    case 'ollama':
      return primary;
    case 'replay':
      return fallback;
    case 'auto':
      return new AutoChatProvider(primary, fallback, env, () => primary.health());
    default: {
      const exhaustive: never = env.LLM_PROVIDER;
      throw new Error(`Неподдерживаемый LLM-провайдер: ${String(exhaustive)}`);
    }
  }
}
