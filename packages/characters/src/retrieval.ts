import type { CharacterCard } from '@lp/contracts';

export interface CorpusEntry {
  id: string;
  text: string;
}

export interface ScoredEntry {
  entry: CorpusEntry;
  score: number;
}

const STOP_WORDS = new Set([
  'а',
  'без',
  'бы',
  'б',
  'в',
  'вам',
  'вас',
  'ве',
  'весь',
  'во',
  'вот',
  'все',
  'всё',
  'всем',
  'вы',
  'где',
  'да',
  'же',
  'за',
  'зачем',
  'и',
  'из',
  'или',
  'им',
  'ими',
  'их',
  'к',
  'как',
  'какая',
  'какие',
  'каким',
  'какой',
  'каком',
  'какое',
  'кем',
  'ко',
  'когда',
  'кого',
  'кому',
  'кто',
  'куда',
  'ли',
  'лишь',
  'мне',
  'меня',
  'мной',
  'мы',
  'на',
  'над',
  'нам',
  'нас',
  'не',
  'него',
  'нее',
  'неё',
  'ней',
  'нем',
  'нём',
  'ни',
  'но',
  'ну',
  'о',
  'об',
  'он',
  'она',
  'они',
  'оно',
  'от',
  'откуда',
  'по',
  'почему',
  'при',
  'про',
  'раз',
  'с',
  'себе',
  'себя',
  'со',
  'собой',
  'собою',
  'та',
  'так',
  'также',
  'такой',
  'там',
  'те',
  'тебе',
  'тебя',
  'тем',
  'то',
  'тоже',
  'той',
  'только',
  'том',
  'ту',
  'ты',
  'у',
  'уж',
  'уже',
  'чем',
  'чего',
  'чём',
  'что',
  'чтоб',
  'чтобы',
  'эта',
  'эти',
  'это',
  'этого',
  'этой',
  'этом',
  'этот',
  'я',
  'tell',
  'about',
  'the',
  'and',
  'you',
  'what',
  'when',
  'why',
  'how',
  'was',
  'were',
  'did',
]);

export function tokenize(text: string): string[] {
  const words = text.toLowerCase().match(/[a-zа-яё0-9]+/gi) ?? [];
  return words.filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

export function buildCorpus(card: CharacterCard): CorpusEntry[] {
  return card.facts.map((text, index) => ({
    id: `${card.slug}-fact-${index}`,
    text,
  }));
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dot / denominator;
}

export function lexicalScore(queryTokens: readonly string[], entry: CorpusEntry): number {
  const entryTokens = new Set(tokenize(entry.text));
  if (queryTokens.length === 0 || entryTokens.size === 0) return 0;

  let hits = 0;
  for (const token of queryTokens) {
    if (entryTokens.has(token)) {
      hits += 1;
      continue;
    }

    // Совпадение по основе слова ловит словоформы: «верфь»/«верфи», «реформой»/«реформу».
    // Считается для каждого токена отдельно, иначе одно прямое совпадение
    // отключало бы учёт остальных словоформ и релевантный факт проходил бы под порог.
    const stem = token.slice(0, Math.max(4, token.length - 2));
    for (const entryToken of entryTokens) {
      if (entryToken.startsWith(stem)) {
        hits += 0.6;
        break;
      }
    }
  }

  return hits / queryTokens.length;
}

export function selectTopEntries(
  scored: readonly ScoredEntry[],
  topK: number,
  minScore: number,
): ScoredEntry[] {
  return scored
    .filter((item) => item.score >= minScore)
    .sort((left, right) => right.score - left.score)
    .slice(0, Math.max(0, topK));
}

export function formatRetrievedFacts(entries: readonly CorpusEntry[]): string {
  if (entries.length === 0) return '';

  return [
    'СВЕДЕНИЯ, ПОДОБРАННЫЕ К ТЕКУЩЕМУ ВОПРОСУ СОБЕСЕДНИКА.',
    'Опирайся на них, когда они уместны; не пересказывай список и не упоминай, что тебе что-то подсказали.',
    ...entries.map((entry) => `- ${entry.text}`),
  ].join('\n');
}
