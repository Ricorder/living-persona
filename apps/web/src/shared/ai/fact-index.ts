import {
  buildCorpus,
  type CorpusEntry,
  cosineSimilarity,
  lexicalScore,
  type ScoredEntry,
  selectTopEntries,
  tokenize,
} from '@lp/characters';
import type { CharacterCard, RetrievalMode } from '@lp/contracts';
import type { ServerEnv } from '../config/env';
import { EmbeddingsUnavailable, OllamaEmbeddingsClient } from './ollama-embeddings';

interface FactIndex {
  model: string;
  entries: readonly CorpusEntry[];
  vectors: readonly (readonly number[])[];
}

const indexes = new Map<string, FactIndex>();
let vectorUnavailableSince = 0;

export interface RetrievalResult {
  // 'off' означает, что подборка не применялась и в промпт идёт весь корпус фактов.
  mode: RetrievalMode;
  entries: readonly CorpusEntry[];
}

function indexKey(slug: string, model: string): string {
  return `${slug}@${model}`;
}

async function ensureIndex(env: ServerEnv, card: CharacterCard): Promise<FactIndex> {
  const key = indexKey(card.slug, env.RETRIEVAL_MODEL);
  const cached = indexes.get(key);
  if (cached) return cached;

  const entries = buildCorpus(card);
  const client = new OllamaEmbeddingsClient(env.OLLAMA_BASE_URL, env.RETRIEVAL_MODEL);
  const vectors = await client.embed(entries.map((entry) => entry.text));

  const index: FactIndex = { model: env.RETRIEVAL_MODEL, entries, vectors };
  indexes.set(key, index);
  return index;
}

export function resetFactIndexes(): void {
  indexes.clear();
  vectorUnavailableSince = 0;
}

export function retrievalMode(): 'vector' | 'cooldown' {
  return vectorUnavailableSince === 0 ? 'vector' : 'cooldown';
}

export async function retrieveFacts(
  env: ServerEnv,
  card: CharacterCard,
  query: string,
): Promise<RetrievalResult> {
  if (!env.RETRIEVAL_ENABLED || env.RETRIEVAL_TOP_K <= 0) {
    return { mode: 'off', entries: [] };
  }

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return { mode: 'off', entries: [] };

  const cooldownPassed = Date.now() - vectorUnavailableSince > env.RETRIEVAL_RETRY_COOLDOWN_MS;

  if (cooldownPassed) {
    try {
      const index = await ensureIndex(env, card);
      const client = new OllamaEmbeddingsClient(env.OLLAMA_BASE_URL, env.RETRIEVAL_MODEL);
      const [queryVector] = await client.embed([query]);

      if (queryVector) {
        const scored: ScoredEntry[] = index.entries.map((entry, position) => ({
          entry,
          score: cosineSimilarity(queryVector, index.vectors[position] ?? []),
        }));
        const selected = selectTopEntries(scored, env.RETRIEVAL_TOP_K, env.RETRIEVAL_MIN_SCORE);
        if (selected.length > 0) {
          return { mode: 'vector', entries: selected.map((item) => item.entry) };
        }
      }
    } catch (error) {
      if (!(error instanceof EmbeddingsUnavailable)) throw error;
      vectorUnavailableSince = Date.now();
      indexes.delete(indexKey(card.slug, env.RETRIEVAL_MODEL));
    }
  }

  const entries = buildCorpus(card);
  const scored: ScoredEntry[] = entries.map((entry) => ({
    entry,
    score: lexicalScore(queryTokens, entry),
  }));
  const selected = selectTopEntries(scored, env.RETRIEVAL_TOP_K, env.RETRIEVAL_MIN_SCORE);

  if (selected.length === 0) return { mode: 'off', entries: [] };

  return { mode: 'lexical', entries: selected.map((item) => item.entry) };
}
