import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPersona } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache } from '../src/shared/config/env';
import { closeDatabase } from '../src/shared/db/sqlite';
import {
  countFacts,
  extractFacts,
  factsAboutUser,
  forgetFacts,
  recallFacts,
  rememberFacts,
} from '../src/shared/state/memory';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-memory-'));
let persona: PersonaCard;

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(sandbox, 'memory.db');
  resetServerEnvCache();
  closeDatabase();

  const found = await getPersona('gleb-dorohov');
  if (!found) throw new Error('персонаж не найден');
  persona = found;
});

afterAll(() => {
  closeDatabase();
  rmSync(sandbox, { recursive: true, force: true });
});

describe('извлечение сведений о собеседнике', () => {
  it('берёт имя, город, возраст и занятие из свободной речи', () => {
    const facts = extractFacts('Меня зовут Анна, я живу в Самаре, мне 34 года, работаю врачом.');
    const keys = facts.map((fact) => fact.subjectKey);

    expect(keys).toContain('имя');
    expect(keys).toContain('город');
    expect(keys).toContain('возраст');
    expect(facts.every((fact) => fact.subject === 'user')).toBe(true);
  });

  it('ловит увлечения и антипатии', () => {
    const facts = extractFacts('Я люблю ходить в походы, не люблю очереди и толпу.');
    expect(facts.some((fact) => fact.subjectKey === 'увлечение')).toBe(true);
    expect(facts.some((fact) => fact.subjectKey === 'не любит')).toBe(true);
  });

  it('на пустой болтовне не выдумывает факты', () => {
    expect(extractFacts('Привет, как жизнь?')).toEqual([]);
  });

  it('в одной реплике не повторяет один и тот же ключ дважды', () => {
    const facts = extractFacts('Меня зовут Анна, меня зовут Анна Петровна');
    expect(facts.filter((fact) => fact.subjectKey === 'имя')).toHaveLength(1);
  });

  // Регрессия на найденный в живом прогоне дефект: /i делал [А-ЯЁ] «любой буквой»,
  // и оценка дня записывалась как занятие. Модель потом повторяла этот мусор.
  it('не принимает жалобу на день за факт о собеседнике', () => {
    const facts = extractFacts('У меня сегодня тяжёлый день, кажется, я всех подвела.');
    expect(facts.map((fact) => fact.claim)).not.toContain('Я сегодня тяжёлый');
    expect(facts.some((fact) => fact.subjectKey === 'занятие')).toBe(false);
  });

  it('не записывает голое «я» и служебные слова', () => {
    expect(extractFacts('Я тут подумал и решил, что я не знаю')).toEqual([]);
    expect(extractFacts('Я, знаете ли, просто зашёл')).toEqual([]);
  });

  it('занятие берёт только из явного маркера', () => {
    expect(extractFacts('Я работаю логопедом в школе').map((fact) => fact.claim)).toContain(
      'Я работаю логопедом',
    );
    expect(
      extractFacts('Я работаю логопедом в школе').some((fact) => fact.subjectKey === 'занятие'),
    ).toBe(true);
  });
});

describe('хранение и обновление памяти', () => {
  it('записывает и читает обратно', () => {
    const written = rememberFacts(persona, extractFacts('Меня зовут Павел, я живу в Казани'), null);
    expect(written).toBeGreaterThanOrEqual(2);

    const stored = factsAboutUser(persona);
    expect(stored.some((fact) => fact.claim.includes('Павел'))).toBe(true);
    expect(stored.some((fact) => fact.claim.includes('Казан'))).toBe(true);
  });

  it('повтор того же факта не плодит строку, а поднимает уверенность до потолка', () => {
    const fresh = {
      subject: 'user' as const,
      subjectKey: 'увлечение',
      claim: 'любит ходить на лыжах',
      confidence: 0.5,
    };
    expect(rememberFacts(persona, [fresh], null)).toBe(1);

    const before = countFacts(persona);
    const confidenceOf = (): number =>
      recallFacts(persona, 'лыжах', 'user', 20).find((item) => item.claim === fresh.claim)
        ?.confidence ?? 0;

    expect(confidenceOf()).toBeCloseTo(0.5, 2);

    rememberFacts(persona, [fresh], null);
    expect(confidenceOf()).toBeGreaterThan(0.5);

    // Дальше рост упирается в потолок, а строка остаётся одна.
    for (let index = 0; index < 10; index += 1) rememberFacts(persona, [fresh], null);
    expect(confidenceOf()).toBeCloseTo(0.99, 2);
    expect(countFacts(persona)).toBe(before);
  });

  it('выборка по запросу поднимает релевантное выше', () => {
    rememberFacts(
      persona,
      [
        {
          subject: 'user',
          subjectKey: 'увлечение',
          claim: 'любит ходить в походы',
          confidence: 0.7,
        },
      ],
      null,
    );
    const picked = recallFacts(persona, 'расскажи про походы', 'user', 3);
    expect(picked.length).toBeGreaterThan(0);
    expect(picked[0]?.claim).toContain('поход');
  });

  it('забывание работает по одному субъекту и целиком', () => {
    expect(forgetFacts(persona, 'user')).toBeGreaterThan(0);
    expect(factsAboutUser(persona)).toEqual([]);
  });
});
