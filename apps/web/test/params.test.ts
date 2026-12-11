import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPersona } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache } from '../src/shared/config/env';
import { closeDatabase } from '../src/shared/db/sqlite';
import {
  adaptationLog,
  applySignal,
  detectSignals,
  getParams,
  LIMITS,
  resetParams,
  topicsRanked,
  touchTopic,
} from '../src/shared/state/params';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-params-'));
let persona: PersonaCard;

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(sandbox, 'params.db');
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

describe('сигналы из текста', () => {
  it('ловит просьбы о стиле', () => {
    expect(detectSignals('Можешь говорить короче?')).toContain('shorter');
    expect(detectSignals('расскажи подробнее про лестницу')).toContain('longer');
    expect(detectSignals('чаще сам начинай разговор')).toContain('more-initiative');
    expect(detectSignals('хватит спрашивать, реже начинай')).toContain('less-initiative');
    expect(detectSignals('будь теплее со мной')).toContain('warmer');
    expect(detectSignals('давай суше и без сюсюканья')).toContain('cooler');
  });

  it('обычная реплика сигналов не даёт', () => {
    expect(detectSignals('Вчера дождь был, ты как?')).toEqual([]);
  });
});

describe('адаптация параметров', () => {
  it('стартует со значений из карточки', () => {
    const params = getParams(persona);
    expect(params.initiative).toBeCloseTo(persona.baseParams.initiative, 3);
    expect(params.verbosity).toBeCloseTo(persona.baseParams.verbosity, 3);
  });

  it('меняет только нужное поле и пишет, что именно изменилось', () => {
    const before = getParams(persona);
    const changes = applySignal(persona, 'shorter', 'кнопка обратной связи');

    expect(changes).toHaveLength(1);
    expect(changes[0]?.field).toBe('verbosity');
    expect(changes[0]?.after).toBeLessThan(before.verbosity);

    const after = getParams(persona);
    expect(after.initiative).toBeCloseTo(before.initiative, 3);
    expect(after.warmth).toBeCloseTo(before.warmth, 3);

    const log = adaptationLog(persona, 1)[0];
    expect(log?.signal).toBe('shorter');
    expect(log?.detail).toContain('кнопка');
  });

  it('упирается в пределы и не уводит стиль вбок', () => {
    for (let index = 0; index < 25; index += 1) applySignal(persona, 'shorter');
    expect(getParams(persona).verbosity).toBeCloseTo(LIMITS.verbosity[0], 3);

    for (let index = 0; index < 25; index += 1) applySignal(persona, 'longer');
    expect(getParams(persona).verbosity).toBeCloseTo(LIMITS.verbosity[1], 3);
  });

  it('вес темы растёт от упоминания и не превышает единицу', () => {
    const name = persona.topics[0]?.name ?? '';
    const before = getParams(persona).topicWeights[name] ?? 0;

    touchTopic(persona, name);
    const after = getParams(persona).topicWeights[name] ?? 0;
    expect(after).toBeGreaterThan(before);

    for (let index = 0; index < 40; index += 1) touchTopic(persona, name);
    expect(getParams(persona).topicWeights[name]).toBeLessThanOrEqual(1);
  });

  it('несуществующая тема игнорируется', () => {
    expect(touchTopic(persona, 'плетение корзин на марсе')).toBeNull();
  });

  it('ранжирование тем идёт по весу', () => {
    const ranked = topicsRanked(persona);
    for (let index = 1; index < ranked.length; index += 1) {
      expect(ranked[index - 1]?.[1] ?? 0).toBeGreaterThanOrEqual(ranked[index]?.[1] ?? 0);
    }
  });

  it('сброс возвращает карточные значения', () => {
    applySignal(persona, 'warmer');
    applySignal(persona, 'more-initiative');
    const fresh = resetParams(persona);

    expect(fresh.initiative).toBeCloseTo(persona.baseParams.initiative, 3);
    expect(fresh.warmth).toBeCloseTo(persona.baseParams.warmth, 3);
    expect(adaptationLog(persona, 3).some((row) => row.signal === 'reset')).toBe(true);
  });
});
