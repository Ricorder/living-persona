import { z } from 'zod';
import type {
  ChatCompletionRequest,
  ChatProvider,
  ChatStreamChunk,
  ProviderHealth,
} from './chat-provider.types';
import corpus from './replay/corpus.json';

const CorpusSchema = z.record(z.string(), z.array(z.string().min(1)));

const CHUNK_WORDS = 3;

function parseCorpus(): Record<string, readonly string[]> {
  const parsed = CorpusSchema.safeParse(corpus);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `Набор записей не прошёл проверку схемы — ${issue ? `${issue.path.join('.')}: ${issue.message}` : 'неизвестная ошибка'}`,
    );
  }
  return parsed.data;
}

function splitChunks(text: string): string[] {
  const words = text.split(' ');
  const chunks: string[] = [];

  for (let index = 0; index < words.length; index += CHUNK_WORDS) {
    const chunk = words.slice(index, index + CHUNK_WORDS).join(' ');
    chunks.push(index === 0 ? chunk : ` ${chunk}`);
  }

  return chunks;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ReplayProviderConfig {
  chunkDelayMs: number;
}

// Ответы не генерируются, а берутся из fixture-файла. Нужен этот слой для того,
// чтобы основной сценарий можно было проверить там, где модель не запускается:
// на слабом железе, в контейнере без весов, в CI.
export class ReplayChatProvider implements ChatProvider {
  readonly id = 'replay';
  readonly model = 'записанный набор';
  private readonly chunkDelayMs: number;

  constructor(config: ReplayProviderConfig) {
    this.chunkDelayMs = config.chunkDelayMs;
  }

  async *stream(request: ChatCompletionRequest): AsyncIterable<ChatStreamChunk> {
    const sets = parseCorpus();
    const set = (request.characterSlug && sets[request.characterSlug]) || sets.default || [];

    if (set.length === 0) {
      yield { text: '' };
      yield { text: '', tokens: 0 };
      return;
    }

    // Индекс считается по числу реплик пользователя в истории: два одинаковых запроса
    // дают одинаковый ответ, поэтому прогон на записях воспроизводим.
    const userTurns = request.turns.filter((turn) => turn.role === 'user').length;
    const reply = set[(Math.max(userTurns, 1) - 1) % set.length] ?? set[0] ?? '';

    // Пауза до первого куска нужна не для красоты: без неё интерфейс никогда не успевает
    // показать «персонаж обдумывает ответ», а с живой моделью этот промежуток есть всегда.
    if (this.chunkDelayMs > 0) await sleep(this.chunkDelayMs);

    for (const chunk of splitChunks(reply)) {
      yield { text: chunk };
      if (this.chunkDelayMs > 0) await sleep(this.chunkDelayMs);
    }

    yield { text: '', tokens: reply.split(' ').length };
  }

  async health(): Promise<ProviderHealth> {
    try {
      const sets = parseCorpus();
      const total = Object.values(sets).reduce((sum, list) => sum + list.length, 0);
      return {
        ok: true,
        detail: `записанный набор: ${Object.keys(sets).length} связок, ${total} реплик`,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { ok: false, detail: reason };
    }
  }
}
