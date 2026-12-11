import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPersona } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache } from '../src/shared/config/env';
import { closeDatabase } from '../src/shared/db/sqlite';
import {
  decayTowards,
  emotionFor,
  labelFor,
  readMood,
  recentMoodEvents,
  recordMoodEvent,
  resetMood,
} from '../src/shared/state/mood';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-mood-'));
let persona: PersonaCard;

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(sandbox, 'mood.db');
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

describe('шкалы настроения', () => {
  it('затухание ведёт к базовой линии и не прыгает через неё', () => {
    expect(decayTowards(1, 0.1, 0, 12)).toBe(1);
    const half = decayTowards(1, 0.1, 12, 12);
    expect(half).toBeCloseTo(0.55, 2);
    const much = decayTowards(1, 0.1, 240, 12);
    expect(much).toBeCloseTo(0.1, 1);
    expect(decayTowards(-0.8, 0.1, 12, 12)).toBeCloseTo(-0.35, 2);
  });

  it('отрицательное или нулевое время ничего не меняет', () => {
    expect(decayTowards(0.4, 0, -5, 12)).toBe(0.4);
    expect(decayTowards(0.4, 0, Number.NaN, 12)).toBe(0.4);
  });

  it('ярлык и аффект портрета заданы для всех полос', () => {
    expect(labelFor(0.8, 0.7)).toBe('воодушевлён');
    expect(labelFor(0.8, 0.2)).toBe('доволен');
    expect(labelFor(0, 0.1)).toBe('ровен');
    expect(labelFor(-0.8, 0.7)).toBe('зол');
    expect(labelFor(-0.8, 0.2)).toBe('тоскливо');
    expect(labelFor(-0.3, 0.7)).toBe('раздражён');

    expect(emotionFor(0.6, 0.5)).toBe('joy');
    expect(emotionFor(-0.6, 0.3)).toBe('sorrow');
    expect(emotionFor(-0.2, 0.3)).toBe('stern');
    expect(emotionFor(0.2, 0.9)).toBe('surprise');
    expect(emotionFor(0.05, 0.2)).toBe('thought');
  });

  it('ни одна пара шкал не даёт пустой ярлык или неизвестный аффект', () => {
    for (let v = -1; v <= 1; v += 0.1) {
      for (let a = 0; a <= 1; a += 0.1) {
        expect(labelFor(v, a).trim().length).toBeGreaterThan(2);
        expect(['neutral', 'joy', 'thought', 'surprise', 'stern', 'sorrow']).toContain(
          emotionFor(v, a),
        );
      }
    }
  });
});

describe('состояние в базе', () => {
  it('инициализируется из карточки', () => {
    const mood = readMood(persona);
    expect(mood).not.toBeNull();
    expect(mood?.valence).toBeCloseTo(persona.moodBaseline.valence, 1);
    expect(mood?.cause).toContain('карточк');
  });

  it('событие двигает настроение и остаётся в журнале с причиной', () => {
    const before = readMood(persona);
    expect(before).not.toBeNull();

    const after = recordMoodEvent(persona, {
      kind: 'life',
      title: 'Ливень затопил верхний ярус',
      detail: 'текло по обшивке',
      dValence: -0.3,
      dArousal: 0.2,
      source: 'life',
    });

    expect(after).not.toBeNull();
    expect(after?.valence).toBeLessThan(before?.valence ?? 0);
    expect(after?.cause).toBe('Ливень затопил верхний ярус');

    const events = recentMoodEvents(persona, 5);
    expect(events[0]?.title).toBe('Ливень затопил верхний ярус');
    expect(Number(events[0]?.before_valence)).toBeCloseTo(before?.valence ?? 0, 2);
    expect(Number(events[0]?.after_valence)).toBeCloseTo(after?.valence ?? 0, 2);
  });

  it('шкалы не вылезают за границы при складывании событий', () => {
    for (let index = 0; index < 8; index += 1) {
      recordMoodEvent(persona, {
        kind: 'joy',
        title: `хорошая новость ${index}`,
        dValence: 0.5,
        dArousal: 0.5,
        source: 'conversation',
      });
    }

    const mood = readMood(persona);
    expect(mood?.valence).toBeLessThanOrEqual(1);
    expect(mood?.arousal).toBeLessThanOrEqual(1);
  });

  it('сброс возвращает к базовой линии и тоже пишется в журнал', () => {
    resetMood(persona);
    const mood = readMood(persona);

    expect(mood?.valence).toBeCloseTo(persona.moodBaseline.valence, 3);
    expect(mood?.cause).toContain('сброшено');
    expect(recentMoodEvents(persona, 1)[0]?.source).toBe('reset');
  });

  it('при недоступной базе настроение читается как null, а не падает', () => {
    process.env.DATABASE_PATH = '/dev/null/nope/mood.db';
    resetServerEnvCache();
    closeDatabase();

    expect(readMood(persona)).toBeNull();
    expect(
      recordMoodEvent(persona, {
        kind: 'x',
        title: 't',
        dValence: 0.1,
        dArousal: 0,
        source: 'life',
      }),
    ).toBeNull();
    expect(recentMoodEvents(persona)).toEqual([]);

    process.env.DATABASE_PATH = path.join(sandbox, 'mood.db');
    resetServerEnvCache();
    closeDatabase();
  });
});
