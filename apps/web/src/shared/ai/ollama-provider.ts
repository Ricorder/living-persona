import type {
  ChatCompletionRequest,
  ChatProvider,
  ChatStreamChunk,
  ProviderHealth,
} from './chat-provider.types';

interface OllamaChatDelta {
  message?: { role?: string; content?: string };
  done?: boolean;
  error?: string;
  eval_count?: number;
}

interface OllamaTag {
  name?: string;
}

interface OllamaTagsResponse {
  models?: OllamaTag[];
}

export interface OllamaProviderConfig {
  baseUrl: string;
  model: string;
  keepAlive: string;
}

export class OllamaChatProvider implements ChatProvider {
  readonly id = 'ollama';
  readonly model: string;
  private readonly baseUrl: string;
  private readonly keepAlive: string;

  constructor(config: OllamaProviderConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.model = config.model;
    this.keepAlive = config.keepAlive;
  }

  async *stream(request: ChatCompletionRequest): AsyncIterable<ChatStreamChunk> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          stream: true,
          think: false,
          keep_alive: this.keepAlive,
          messages: [
            { role: 'system', content: request.system },
            ...request.turns.map((turn) => ({
              role: turn.role === 'character' ? 'assistant' : 'user',
              content: turn.content,
            })),
            ...(request.trailingContext
              ? [{ role: 'system', content: request.trailingContext }]
              : []),
          ],
          options: {
            temperature: request.temperature,
            num_predict: request.maxTokens,
            repeat_penalty: 1.15,
            // Дефолтных 4096 не хватает: устойчивый промпт около 2100 токенов плюс
            // история, изменчивый хвост и генерация. При переполнении Ollama делает
            // context shift и отбрасывает середину разговора — ответы начинают
            // игнорировать последние реплики. Найдено по логу сервера моделей.
            num_ctx: request.contextTokens,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detail = await response.text().catch(() => '');
        throw new Error(
          `Ollama ответила ${response.status} ${response.statusText}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.length === 0) continue;

          let payload: OllamaChatDelta;
          try {
            payload = JSON.parse(trimmed) as OllamaChatDelta;
          } catch {
            continue;
          }

          if (payload.error) {
            throw new Error(`Ollama: ${payload.error}`);
          }

          const text = payload.message?.content;
          if (text) yield { text };

          if (payload.done) yield { text: '', tokens: payload.eval_count ?? null };
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async health(): Promise<ProviderHealth> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, { cache: 'no-store' });
      if (!response.ok) {
        return { ok: false, detail: `Ollama ответила ${response.status} на /api/tags` };
      }

      const payload = (await response.json()) as OllamaTagsResponse;
      const names = (payload.models ?? [])
        .map((model) => model.name ?? '')
        .filter((name) => name.length > 0);

      if (names.length === 0) {
        return { ok: false, detail: 'Ollama работает, но не скачана ни одна модель' };
      }

      const wanted = this.model.split(':')[0];
      const found = names.find((name) => name.split(':')[0] === wanted);

      return found
        ? { ok: true, detail: `модель ${found} готова` }
        : { ok: false, detail: `нужна модель ${this.model}, доступны: ${names.join(', ')}` };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        detail: `Ollama недоступна на ${this.baseUrl} (${reason}). Запустите: ollama serve`,
      };
    }
  }
}
