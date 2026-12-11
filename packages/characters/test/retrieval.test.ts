import type { PersonaCard } from '@lp/contracts';
import { describe, expect, it } from 'vitest';
import { getPersona } from '../src/lookup';
import {
  buildCorpus,
  formatRetrievedFacts,
  lexicalScore,
  selectTopEntries,
  tokenize,
} from '../src/retrieval';

async function persona(): Promise<PersonaCard> {
  const found = await getPersona('gleb-dorohov');
  if (!found) throw new Error('персонаж не найден');
  return found;
}

describe('токенизация', () => {
  it('режет на слова и отбрасывает стоп-слова и короткие штучки', () => {
    const tokens = tokenize('А я вот про наличники тебе расскажу');
    expect(tokens).toContain('наличники');
    expect(tokens).not.toContain('я');
    expect(tokens).not.toContain('тебе');
  });

  it('учитывает словоформы через основу', () => {
    const entry = { id: 'e', text: 'про наличники и резную деталь' };
    const direct = lexicalScore(tokenize('наличники'), entry);
    const none = lexicalScore(tokenize('трамвай'), entry);
    expect(direct).toBeGreaterThan(none);
    expect(none).toBe(0);
  });
});

describe('корпус живого персонажа', () => {
  it('строится из биографии, быта, друзей и историй, а не из пустоты', async () => {
    const entries = buildCorpus(await persona());
    expect(entries.length).toBeGreaterThan(20);

    const kinds = new Set(entries.map((entry) => entry.kind));
    for (const kind of ['биография', 'быт', 'друг', 'история']) {
      expect(kinds.has(kind as never), `нет записей вида ${kind}`).toBe(true);
    }
  });

  it('идентификаторы уникальны', async () => {
    const ids = buildCorpus(await persona()).map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('открытая линия друга попадает в корпус дословно', async () => {
    const card = await persona();
    const thread = card.friends[0]?.thread ?? '';
    const entries = buildCorpus(card);
    expect(entries.some((entry) => entry.text.includes(thread.slice(0, 25)))).toBe(true);
  });
});

describe('подбор к вопросу', () => {
  it('на вопрос про ваху Тимура поднимает строку про Тимура', async () => {
    const card = await persona();
    const entries = buildCorpus(card);
    const scored = entries.map((entry) => ({
      entry,
      score: lexicalScore(tokenize('Тимур уедет на вахту'), entry),
    }));
    const top = selectTopEntries(scored, 3, 0.1);

    expect(top.length).toBeGreaterThan(0);
    expect(top[0]?.entry.text).toContain('Тимур');
  });

  it('пустой вопрос ничего не подбирает', async () => {
    const card = await persona();
    const scored = buildCorpus(card).map((entry) => ({ entry, score: lexicalScore([], entry) }));
    expect(selectTopEntries(scored, 5, 0.2)).toEqual([]);
  });

  it('подобранное помечено как воспоминание, а не как внешний факт', async () => {
    const card = await persona();
    const text = formatRetrievedFacts(buildCorpus(card).slice(0, 2));
    expect(text).toContain('ВОПРОСУ');
    expect(text).toMatch(/воспоминания/);
    expect(text).toMatch(/\[(биография|быт|друг|история|интерес|черта)\]/);
  });

  it('пустая подборка даёт пустую строку', () => {
    expect(formatRetrievedFacts([])).toBe('');
  });
});
