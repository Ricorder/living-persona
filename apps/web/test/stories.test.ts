import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPersona } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache } from '../src/shared/config/env';
import { closeDatabase } from '../src/shared/db/sqlite';
import { listTranscript, openSession } from '../src/shared/state/conversation';
import { recentMoodEvents } from '../src/shared/state/mood';
import {
  bumpArcTurns,
  ensureArcs,
  findConflict,
  hasExplanation,
  listArcs,
  openStoryLines,
  progressDueArc,
  TURNS_BETWEEN_PROGRESS,
} from '../src/shared/state/stories';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-stories-'));
let persona: PersonaCard;

let sessionId = 0;

function advanceTurns(times: number): void {
  for (let index = 0; index < times; index += 1) bumpArcTurns(persona);
}

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(sandbox, 'stories.db');
  resetServerEnvCache();
  closeDatabase();

  const found = await getPersona('gleb-dorohov');
  if (!found) throw new Error('персонаж не найден');
  persona = found;
  sessionId = openSession(persona)?.session.id ?? 0;
  expect(sessionId).toBeGreaterThan(0);
});

afterAll(() => {
  closeDatabase();
  rmSync(sandbox, { recursive: true, force: true });
});

describe('проверка непротиворечивости', () => {
  it('находит противоположные утверждения', () => {
    expect(findConflict(['Тимур уехал на вахту'], 'Тимур остался до марта')).toBe(
      'уехал / остался',
    );
    expect(findConflict(['она продала дом'], 'она оставила дом')).not.toBeNull();
    expect(findConflict(['Тимур уехал'], 'Кровля почти закрыта')).toBeNull();
  });

  it('различает объяснение и голый разворот', () => {
    expect(hasExplanation('я просил остаться, но потом он сам решил')).toBe(true);
    expect(hasExplanation('он передумал, потому что семья против')).toBe(true);
    expect(hasExplanation('Тимур остался')).toBe(false);
  });
});

describe('развитие историй между разговорами', () => {
  it('линия заводится по каждой истории из карточки и не дублируется', () => {
    expect(ensureArcs(persona)).toBe(persona.storySeeds.length);
    ensureArcs(persona);

    const arcs = listArcs(persona);
    expect(arcs.length).toBe(persona.storySeeds.length);
    expect(arcs.every((arc) => arc.stage === 'seed')).toBe(true);
  });

  it('раньше срока история не двигается', () => {
    expect(progressDueArc(persona, null)).toBeNull();
  });

  it('после положенных реплик получает следующую стадию, запись в ленту и сдвиг настроения', () => {
    advanceTurns(TURNS_BETWEEN_PROGRESS);

    const result = progressDueArc(persona, sessionId);
    expect(result?.applied).toBe(true);
    expect(result?.arc.stage).toBe('open');

    const note = listTranscript(persona, 10).find((row) => row.kind === 'story');
    expect(note).toBeDefined();
    expect(note?.content.length).toBeGreaterThan(20);
    expect(note?.meta).toContain('arcSlug');

    expect(recentMoodEvents(persona, 5).some((event) => event.kind === 'story')).toBe(true);
  });

  it('только что двинутая линия не сдвигается повторно без новых реплик', () => {
    // Счётчик у двинутой линии обнулён, поэтому следующий ход берёт другую
    // линию, а не догоняет ту же самую дважды подряд.
    const moved = listArcs(persona).find((arc) => arc.stage !== 'seed');
    if (!moved) throw new Error('ни одна линия не двинулась в предыдущем тесте');

    const stageOfMoved = (): string | undefined =>
      listArcs(persona).find((arc) => arc.slug === moved.slug)?.stage;

    for (let index = 0; index < 6; index += 1) {
      const step = progressDueArc(persona, sessionId);
      if (step?.applied) expect(step.arc.slug).not.toBe(moved.slug);
      expect(stageOfMoved()).toBe(moved.stage);
    }
  });

  it('линии для промпта существуют и подписаны стадией', () => {
    const lines = openStoryLines(persona);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/\[(заготовлено|завязка|развивается)\]/);
  });

  it('история доходит до завершения и перестаёт двигаться', () => {
    for (let step = 0; step < 10; step += 1) {
      advanceTurns(TURNS_BETWEEN_PROGRESS);
      progressDueArc(persona, sessionId);
    }

    const arcs = listArcs(persona);
    expect(arcs.every((arc) => arc.stage === 'resolved')).toBe(true);
    expect(progressDueArc(persona, sessionId)).toBeNull();
    expect(openStoryLines(persona)).toEqual([]);
  });
});
