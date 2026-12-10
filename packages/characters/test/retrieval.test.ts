import { describe, expect, it } from 'vitest';
import { getCharacter } from '../src/lookup';
import {
  buildCorpus,
  cosineSimilarity,
  formatRetrievedFacts,
  lexicalScore,
  type ScoredEntry,
  selectTopEntries,
  tokenize,
} from '../src/retrieval';

describe('tokenize', () => {
  it('приводит к нижнему регистру и отбрасывает стоп-слова', () => {
    expect(tokenize('Когда Пётр I работал на верфи?')).not.toContain('когда');
    expect(tokenize('Когда Пётр I работал на верфи?')).toContain('верфи');
  });

  it('отбрасывает короткие слова', () => {
    expect(tokenize('я и ты о нём')).toEqual([]);
  });

  it('оставляет числа и латиницу', () => {
    expect(tokenize('в 1703 году основан Санкт-Петербург')).toContain('1703');
  });
});

describe('cosineSimilarity', () => {
  it('даёт 1 для одинаковых векторов', () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 6);
  });

  it('даёт 0 для ортогональных векторов', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 6);
  });

  it('даёт -1 для противоположных', () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 6);
  });

  it('безопасна на нулевом векторе и на разной длине', () => {
    expect(cosineSimilarity([0, 0], [0, 0])).toBe(0);
    expect(cosineSimilarity([1, 2], [1])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });
});

describe('lexicalScore', () => {
  const entry = { id: 'x', text: 'Пётр работал плотником на верфи в Амстердаме.' };

  it('оценивает выше текст с прямыми совпадениями', () => {
    const tokens = tokenize('кто работал на верфи');
    expect(lexicalScore(tokens, entry)).toBeGreaterThan(0);
    expect(lexicalScore(tokens, { id: 'y', text: 'Екатерина основала Эрмитаж.' })).toBe(0);
  });

  it('ловит словоформы через основу слова', () => {
    const tokens = tokenize('верфь');
    expect(lexicalScore(tokens, entry)).toBeGreaterThan(0);
  });

  it('учитывает словоформы вместе с прямыми совпадениями, а не вместо них', async () => {
    const card = await getCharacter('peter-the-great');
    if (!card) throw new Error('персонаж не найден');

    const tokens = tokenize('Сколько губерний ты учредил своей реформой?');
    const scored = buildCorpus(card).map((item) => ({
      entry: item,
      score: lexicalScore(tokens, item),
    }));
    const best = scored.reduce((top, item) => (item.score > top.score ? item : top));

    expect(best.score).toBeGreaterThanOrEqual(0.2);
    expect(best.entry.text).toContain('губернскую');
  });

  it('даёт ноль на пустом запросе', () => {
    expect(lexicalScore([], entry)).toBe(0);
  });
});

describe('selectTopEntries', () => {
  const entries: ScoredEntry[] = [
    { entry: { id: 'a', text: 'а' }, score: 0.2 },
    { entry: { id: 'b', text: 'б' }, score: 0.9 },
    { entry: { id: 'c', text: 'в' }, score: 0.5 },
    { entry: { id: 'd', text: 'г' }, score: 0.05 },
  ];

  it('сортирует по убыванию и режет по topK', () => {
    const top = selectTopEntries(entries, 2, 0);
    expect(top.map((item) => item.entry.id)).toEqual(['b', 'c']);
  });

  it('отсекает всё ниже порога', () => {
    const top = selectTopEntries(entries, 10, 0.3);
    expect(top.map((item) => item.entry.id)).toEqual(['b', 'c']);
  });

  it('возвращает пустой список при нулевом topK', () => {
    expect(selectTopEntries(entries, 0, 0)).toEqual([]);
  });
});

describe('buildCorpus и formatRetrievedFacts', () => {
  it('корпус содержит все факты с уникальными id', async () => {
    const card = await getCharacter('socrates');
    if (!card) throw new Error('персонаж не найден');

    const corpus = buildCorpus(card);
    expect(corpus).toHaveLength(card.facts.length);
    expect(new Set(corpus.map((entry) => entry.id)).size).toBe(corpus.length);
  });

  it('пустая подборка форматируется в пустую строку', () => {
    expect(formatRetrievedFacts([])).toBe('');
  });

  it('непустая подборка содержит каждый факт', async () => {
    const card = await getCharacter('peter-the-great');
    if (!card) throw new Error('персонаж не найден');

    const corpus = buildCorpus(card);
    const text = formatRetrievedFacts(corpus.slice(0, 3));
    for (const entry of corpus.slice(0, 3)) {
      expect(text).toContain(entry.text);
    }
    expect(text).toContain('СВЕДЕНИЯ, ПОДОБРАННЫЕ К ТЕКУЩЕМУ ВОПРОСУ');
  });
});

describe('поиск по реальному каталогу', () => {
  it('вопрос про зубы Петра находит факт про зубы', async () => {
    const card = await getCharacter('peter-the-great');
    if (!card) throw new Error('персонаж не найден');

    const tokens = tokenize('правда что Пётр сам вырывал себе зубы');
    const scored = buildCorpus(card).map((entry) => ({
      entry,
      score: lexicalScore(tokens, entry),
    }));
    const top = selectTopEntries(scored, 3, 0.1);

    expect(top.length).toBeGreaterThan(0);
    expect(top[0]?.entry.text).toContain('зуб');
  });

  it('вопрос про Эрмитаж находит факт про Эрмитаж у Екатерины', async () => {
    const card = await getCharacter('catherine-the-great');
    if (!card) throw new Error('персонаж не найден');

    const tokens = tokenize('что такое Эрмитаж и когда он основан');
    const scored = buildCorpus(card).map((entry) => ({
      entry,
      score: lexicalScore(tokens, entry),
    }));
    const top = selectTopEntries(scored, 3, 0.1);

    expect(top[0]?.entry.text).toContain('Эрмитаж');
  });
});
