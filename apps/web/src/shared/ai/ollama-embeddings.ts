export class EmbeddingsUnavailable extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'EmbeddingsUnavailable';
  }
}

export interface EmbeddingsClient {
  readonly model: string;
  embed(texts: readonly string[]): Promise<number[][]>;
}

interface OllamaEmbedResponse {
  embeddings?: number[][];
  error?: string;
}

export class OllamaEmbeddingsClient implements EmbeddingsClient {
  readonly model: string;
  private readonly baseUrl: string;

  constructor(baseUrl: string, model: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.model = model;
  }

  async embed(texts: readonly string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, input: [...texts] }),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new EmbeddingsUnavailable(`Ollama недоступна для эмбеддингов: ${reason}`);
    }

    if (!response.ok) {
      const detail = (await response.json().catch(() => null)) as OllamaEmbedResponse | null;
      throw new EmbeddingsUnavailable(
        `эмбеддинги ${this.model}: HTTP ${response.status}${detail?.error ? ` — ${detail.error}` : ''}`,
      );
    }

    const payload = (await response.json()) as OllamaEmbedResponse;
    const vectors = payload.embeddings;

    if (!Array.isArray(vectors) || vectors.length !== texts.length) {
      throw new EmbeddingsUnavailable(
        `эмбеддинги ${this.model}: получено ${Array.isArray(vectors) ? vectors.length : 0} векторов на ${texts.length} текстов`,
      );
    }

    return vectors;
  }
}
