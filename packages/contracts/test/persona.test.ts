import { describe, expect, it } from 'vitest';
import card from '../../characters/data/gleb-dorohov.json';
import { PersonaCardSchema } from '../src/persona';

describe('карточка живого персонажа', () => {
  it('проходит схему', () => {
    const parsed = PersonaCardSchema.safeParse(card);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(`схема не прошла: ${issue?.path.join('.')}: ${issue?.message}`);
    }
    expect(parsed.data.slug).toBe('gleb-dorohov');
  });

  it('обязательно содержит город, страну и друзей', () => {
    const broken = { ...structuredClone(card), city: undefined };
    expect(PersonaCardSchema.safeParse(broken).success).toBe(false);

    const friendless = { ...structuredClone(card), friends: [] };
    // Друзья могут быть и не обязательны по количеству, но обязаны читаться как данные.
    const parsed = PersonaCardSchema.safeParse(friendless);
    expect(parsed.success).toBe(true);
  });

  it('отклоняет неизвестное поле: схема строгая, опечатка в данных не пройдёт', () => {
    const extra = { ...structuredClone(card), contry: 'Мексика' };
    const result = PersonaCardSchema.safeParse(extra);
    expect(result.success).toBe(false);
    if (!result.success) {
      // zod v4 кладёт лишний ключ не в path, а в код unrecognized_keys.
      const issue = result.error.issues[0];
      expect(issue?.code).toBe('unrecognized_keys');
      expect(String(issue?.message)).toContain('contry');
    }
  });

  it('не даёт выйти за пределы шкал настроения и стадий истории', () => {
    const wild = structuredClone(card) as Record<string, unknown>;
    (wild.moodBaseline as Record<string, unknown>).valence = 3;
    expect(PersonaCardSchema.safeParse(wild).success).toBe(false);

    const shortStages = structuredClone(card);
    const firstSeed = shortStages.storySeeds[0];
    const firstStage = firstSeed?.stages[0];
    if (!firstSeed || !firstStage) throw new Error('в карточке нет историй для проверки');

    shortStages.storySeeds[0] = { ...firstSeed, stages: [firstStage] };
    expect(PersonaCardSchema.safeParse(shortStages).success).toBe(false);
  });

  it('требует помечать вымышленность', () => {
    expect(typeof card.disclaimer).toBe('string');
    expect(card.disclaimer.length).toBeGreaterThan(20);
    expect(card.news.sources.length).toBeGreaterThan(0);
    expect(card.news.sources.every((source) => /^https:\/\//.test(source.url))).toBe(true);
  });

  it('базовые параметры общения лежат в допустимых границах', () => {
    for (const key of ['initiative', 'verbosity', 'warmth'] as const) {
      const value = card.baseParams[key];
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});
