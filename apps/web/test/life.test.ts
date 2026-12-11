import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPersona } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache } from '../src/shared/config/env';
import { closeDatabase, openDatabase } from '../src/shared/db/sqlite';
import { appendMessage, openSession, touchSession } from '../src/shared/state/conversation';
import { applyElapsedLife, hoursAway } from '../src/shared/state/life';
import { readMood, resetMood } from '../src/shared/state/mood';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-life-'));
let persona: PersonaCard;
let sessionId = 0;

// События жизни помечаются днём, и один день применяется один раз. Поэтому у
// каждой проверки своя опорная дата: иначе следующий тест увидит уже выданные
// дни и сделает вывод, что событий нет.
function dateOf(day: string): Date {
  return new Date(`${day}T12:00:00.000Z`);
}

function rewindSessionTo(when: Date): void {
  const db = openDatabase();
  if (!db) throw new Error('база не открылась');
  db.prepare('update sessions set last_seen_at = ? where id = ?').run(
    when.toISOString(),
    sessionId,
  );
}

function agoHours(now: Date, hours: number): Date {
  return new Date(now.getTime() - hours * 3_600_000);
}

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(sandbox, 'life.db');
  resetServerEnvCache();
  closeDatabase();

  const found = await getPersona('gleb-dorohov');
  if (!found) throw new Error('персонаж не найден');
  persona = found;

  const opened = openSession(persona);
  if (!opened) throw new Error('сессия не открылась');
  expect(opened.isNew).toBe(true);
  sessionId = opened.session.id;
});

afterAll(() => {
  closeDatabase();
  rmSync(sandbox, { recursive: true, force: true });
});

describe('жизнь между разговорами', () => {
  it('за несколько часов ничего не происходит', () => {
    const now = dateOf('2026-12-11');
    rewindSessionTo(agoHours(now, 3));

    expect(hoursAway(persona)).toBeGreaterThanOrEqual(0);
    expect(applyElapsedLife(persona, sessionId, now)).toEqual([]);
  });

  it('за сутки подставляются события и у каждого есть описание', () => {
    const now = dateOf('2026-12-11');
    rewindSessionTo(agoHours(now, 24));

    const applied = applyElapsedLife(persona, sessionId, now);
    expect(applied.length).toBeGreaterThan(0);
    expect(applied.length).toBeLessThanOrEqual(2);
    expect(applied.every((item) => item.detail.length > 20)).toBe(true);
  });

  it('за трое суток событий больше трёх не бывает — персонаж не живёт быстрее времени', () => {
    const now = dateOf('2026-12-15');
    rewindSessionTo(agoHours(now, 72));
    expect(applyElapsedLife(persona, sessionId, now).length).toBeLessThanOrEqual(3);
  });

  it('одно и то же событие в один день применяется один раз', () => {
    const now = dateOf('2027-02-01');

    rewindSessionTo(agoHours(now, 48));
    const first = applyElapsedLife(persona, sessionId, now).length;

    rewindSessionTo(agoHours(now, 48));
    const second = applyElapsedLife(persona, sessionId, now).length;

    expect(first).toBeGreaterThan(0);
    expect(second).toBe(0);
  });

  it('событие двигает настроение и оставляет причину в журнале', () => {
    const now = dateOf('2027-03-05');
    resetMood(persona);
    rewindSessionTo(agoHours(now, 60));

    const applied = applyElapsedLife(persona, sessionId, now);
    expect(applied.length).toBeGreaterThan(0);

    const after = readMood(persona);
    expect(after).not.toBeNull();
    // Причина обязана быть непустой: настроение без причины невозможно проверить.
    expect((after?.cause ?? '').length).toBeGreaterThan(3);
    expect(Math.abs(after?.valence ?? 0)).toBeLessThanOrEqual(1);
  });

  it('реплики пишутся в сессию и обновляют её метку времени', async () => {
    touchSession(sessionId);
    await appendMessage({ persona, sessionId, role: 'user', content: 'Здравствуй.' });
    expect(hoursAway(persona)).toBeLessThan(0.1);
  });
});
