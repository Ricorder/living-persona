import type { PersonaParams } from '@lp/contracts';
import { describe, expect, it } from 'vitest';
import { getPersona, listPersonas, searchPersonas } from '../src/lookup';
import { buildContextBlock, buildSystemPrompt } from '../src/prompt';
import { buildCorpus } from '../src/retrieval';

const PARAMS: PersonaParams = { initiative: 0.55, verbosity: 0.5, warmth: 0.6 };

describe('каталог', () => {
  it('загружает живого персонажа и только его', async () => {
    const personas = await listPersonas();
    expect(personas.length).toBeGreaterThanOrEqual(1);
    expect((await getPersona('gleb-dorohov'))?.city).toBe('Нижний Новгород');
  });

  it('исторических карточек от pet-проекта больше нет', async () => {
    expect(await getPersona('peter-the-great')).toBeUndefined();
  });

  it('ищется по городу и занятию', async () => {
    expect((await searchPersonas('Новгород')).length).toBe(1);
    expect((await searchPersonas('реставратор')).length).toBe(1);
    expect((await searchPersonas('космонавт')).length).toBe(0);
  });

  it('каждая история имеет минимум две стадии, а друзья — открытую линию', async () => {
    const persona = await getPersona('gleb-dorohov');
    expect(persona?.storySeeds.every((seed) => seed.stages.length >= 2)).toBe(true);
    expect(persona?.friends.every((friend) => friend.thread.length > 10)).toBe(true);
  });
});

describe('системный промпт: слой устойчивых черт', () => {
  it('собирается из данных карточки, а не из догадок модели', async () => {
    const persona = await getPersona('gleb-dorohov');
    if (!persona) throw new Error('персонаж не найден');
    const prompt = buildSystemPrompt(persona, PARAMS);

    expect(prompt).toContain('Глеб Дорохов');
    expect(prompt).toContain('Нижний Новгород');
    expect(prompt).toContain('реставратор деревянного зодчества');
    for (const friend of persona.friends) expect(prompt).toContain(friend.name);
    for (const trait of persona.temperament) expect(prompt).toContain(trait);
  });

  it('бытовые списки не раздувают устойчивый промпт, но остаются в подборе', async () => {
    const persona = await getPersona('gleb-dorohov');
    if (!persona) throw new Error('персонаж не найден');
    const prompt = buildSystemPrompt(persona, PARAMS);
    const corpus = buildCorpus(persona);

    // Локальная модель на объёмном промпте теряет последнюю реплику собеседника,
    // поэтому привычки и распорядок живут не в нём, а в корпусе подбора.
    for (const habit of persona.habits) {
      expect(prompt).not.toContain(habit);
      expect(corpus.some((entry) => entry.text.includes(habit))).toBe(true);
    }
    for (const item of persona.routine) {
      expect(prompt).not.toContain(item.what);
      expect(corpus.some((entry) => entry.text.includes(item.what))).toBe(true);
    }
    for (const interest of persona.interests) {
      expect(corpus.some((entry) => entry.text.includes(interest))).toBe(true);
    }
  });

  it('исторических якорей из pet-проекта не осталось', async () => {
    const persona = await getPersona('gleb-dorohov');
    if (!persona) throw new Error('персонаж не найден');
    const prompt = buildSystemPrompt(persona, PARAMS);

    expect(prompt).not.toMatch(/knowledgeCutoff|году до н\. э\.|после .* года ты не знаешь/);
  });

  it('правила честно покрывают спор, незнание, вымысел и чувства собеседника', async () => {
    const persona = await getPersona('gleb-dorohov');
    if (!persona) throw new Error('персонаж не найден');
    const prompt = buildSystemPrompt(persona, PARAMS);

    expect(prompt).toContain('Ты можешь не согласиться');
    expect(prompt).toContain('Если чего-то не знаешь — скажи');
    expect(prompt).toMatch(/вымышлен/i);
    expect(prompt).toContain('похоже, тебя это задело');
    expect(prompt).not.toMatch(/^- Ты утверждаешь, что точно знаешь его чувства/);
  });

  it('настройки меняют формулировки стиля, но не раздел о личности', async () => {
    const persona = await getPersona('gleb-dorohov');
    if (!persona) throw new Error('персонаж не найден');

    const short = buildSystemPrompt(persona, { ...PARAMS, verbosity: 0.1 });
    const long = buildSystemPrompt(persona, { ...PARAMS, verbosity: 0.9 });
    const passive = buildSystemPrompt(persona, { ...PARAMS, initiative: 0.1 });
    const active = buildSystemPrompt(persona, { ...PARAMS, initiative: 0.9 });

    expect(short).toContain('одна-две фразы');
    expect(long).toContain('до 8 предложений');
    expect(passive).toContain('Свои темы не поднимай');
    expect(active).toContain('Чаще начинай сам');

    // Личность от настроек не зависит: блок «КТО ТЫ» в обоих случаях идентичен.
    const traits = (text: string): string => text.split('ЖЁСТКИЕ ПРАВИЛА')[0] ?? '';
    expect(traits(short)).toBe(traits(long));
    expect(traits(passive)).toBe(traits(active));
  });
});

describe('изменчивые слои промпта', () => {
  it('настроение попадает в контекст вместе с причиной', async () => {
    const context = buildContextBlock({
      mood: {
        label: 'раздражён',
        valence: -0.3,
        arousal: 0.6,
        cause: 'Срыв поставки лака',
        age: '2 ч',
      },
    });

    expect(context).toContain('раздражён');
    expect(context).toContain('Почему: Срыв поставки лака');
    expect(context).toContain('Держится: 2 ч');
    expect(context).toContain('На убеждения и ценности оно не влияет');
  });

  it('память и новости разделены и каждая подписана своим источником', () => {
    const context = buildContextBlock({
      memory: {
        aboutUser: ['Меня зовут Анна (уверенность 0.90)'],
        personaEvents: ['Ливень затопил верхний ярус'],
        friendThreads: ['Зоя Лаптева: пишет книгу'],
        openStories: ['Дом на Славянском спуске [завязка]: два наличника сгнили'],
      },
      news: [
        {
          headline: 'В Нижнем Новгороде закрыли движение по Мызринской',
          source: 'Прогород (пример данных)',
          url: 'https://www.progorodnn.ru/news/1',
          publishedLabel: '3 ч назад',
        },
      ],
    });

    expect(context).toContain('ТВОЯ ПАМЯТЬ');
    expect(context).toContain('Меня зовут Анна');
    expect(context).toContain('НАСТОЯЩИЕ НОВОСТИ');
    expect(context).toContain('https://www.progorodnn.ru/news/1');
    expect(context).toContain('это не твои выдумки');
  });

  it('пустой контекст не производит мусор', () => {
    expect(buildContextBlock({})).toBe('');
    expect(
      buildContextBlock({
        memory: { aboutUser: [], personaEvents: [], friendThreads: [], openStories: [] },
      }),
    ).toBe('');
  });
});
