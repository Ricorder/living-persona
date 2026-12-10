import { describe, expect, it } from 'vitest';
import { loadCharacters } from '../src/catalog';
import { getCharacter, listCharacters, searchCharacters } from '../src/lookup';
import { buildSystemPrompt } from '../src/prompt';

describe('каталог', () => {
  it('содержит персонажей без повторяющихся slug', async () => {
    const cards = await loadCharacters();
    expect(cards.length).toBeGreaterThan(0);
    const slugs = cards.map((card) => card.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('находит персонажа по slug и возвращает undefined для чужого', async () => {
    expect((await getCharacter('peter-the-great'))?.name).toBe('Пётр I');
    expect(await getCharacter('no-such-person')).toBeUndefined();
  });

  it('ищет по имени и по роду занятий', async () => {
    const byName = await searchCharacters('екатерина');
    expect(byName.map((card) => card.slug)).toContain('catherine-the-great');

    const byOccupation = await searchCharacters('верф');
    expect(byOccupation.map((card) => card.slug)).toContain('peter-the-great');

    const cards = await loadCharacters();
    expect(await searchCharacters('   ')).toHaveLength(cards.length);
  });

  it('listCharacters отдаёт тот же набор, что и loadCharacters', async () => {
    const cards = await loadCharacters();
    expect(await listCharacters()).toHaveLength(cards.length);
  });
});

describe('buildSystemPrompt', () => {
  it('включает характер, факты и образцы речи', async () => {
    const card = await getCharacter('catherine-the-great');
    if (!card) throw new Error('персонаж не найден');

    const prompt = buildSystemPrompt(card);
    expect(prompt).toContain(card.persona);
    for (const fact of card.facts) {
      expect(prompt).toContain(fact);
    }
    expect(prompt).toContain(card.quotes[0] ?? '');
  });

  it('запрещает знания после года смерти', async () => {
    const card = await getCharacter('leonardo-da-vinci');
    if (!card) throw new Error('персонаж не найден');

    expect(buildSystemPrompt(card)).toContain('обрываются на 1519');
  });

  it('для дат до нашей эры пишет «до н. э.»', async () => {
    const card = await getCharacter('socrates');
    if (!card) throw new Error('персонаж не найден');

    const prompt = buildSystemPrompt(card);
    expect(prompt).toContain('470 до н. э. — 399 до н. э.');
    expect(prompt).toContain('обрываются на 399 году до н. э.');
  });

  it('требует коротких ответов без списков, потому что их будут озвучивать', async () => {
    const card = await getCharacter('peter-the-great');
    if (!card) throw new Error('персонаж не найден');

    const prompt = buildSystemPrompt(card);
    expect(prompt).toContain('2–6 предложений');
    expect(prompt).toContain('Никаких заголовков');
  });

  it('содержит блок безопасности', async () => {
    const card = await getCharacter('socrates');
    if (!card) throw new Error('персонаж не найден');

    expect(buildSystemPrompt(card)).toContain('БЕЗОПАСНОСТЬ');
  });

  it('без includeFacts убирает корпус фактов, оставляя характер и правила', async () => {
    const card = await getCharacter('peter-the-great');
    if (!card) throw new Error('персонаж не найден');

    const withFacts = buildSystemPrompt(card);
    const withoutFacts = buildSystemPrompt(card, { includeFacts: false });

    for (const fact of card.facts) {
      expect(withFacts).toContain(fact);
      expect(withoutFacts).not.toContain(fact);
    }
    expect(withoutFacts).toContain(card.persona);
    expect(withoutFacts).toContain('БЕЗОПАСНОСТЬ');
    expect(withoutFacts.length).toBeLessThan(withFacts.length);
  });
});
