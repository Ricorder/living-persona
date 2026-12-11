import type { PersonaCard } from '@lp/contracts';
import { openDatabase } from '@/shared/db/sqlite';
import { appendMessage, hoursSinceLastSeen, latestSession } from './conversation';
import { recordMoodEvent } from './mood';

export interface AppliedLife {
  title: string;
  detail: string;
  dValence: number;
  dArousal: number;
}

// Сколько событий жизни подставить на прошедшее время. Двенадцать часов — одно,
// сутки — два, больше полутора суток — три: персонаж не обязан «жить» быстрее,
// чем шло время.
function eventsForHours(hours: number): number {
  if (hours < 8) return 0;
  return Math.min(3, Math.max(1, Math.floor(hours / 12)));
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function hash(text: string): number {
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) % 100_000_007;
  }
  return value;
}

/**
 * Между разговорами у персонажа проходит жизнь. События берутся из карточки и
 * выбираются детерминированно по дню, чтобы прогон можно было повторить, а связь
 * «событие -> настроение» осталась в журнале.
 */
export function applyElapsedLife(
  persona: PersonaCard,
  sessionId: number | null,
  now = new Date(),
): AppliedLife[] {
  const db = openDatabase();
  if (!db) return [];

  // Часы считаем от того же момента, которым помечаем дни событий. Иначе тесты с
  // заданной датой и реальное время расходятся: часы из Date.now(), а дни из now.
  const session = latestSession(persona);
  const lastSeen = session ? Date.parse(session.last_seen_at) : Number.NaN;
  const hours = Number.isNaN(lastSeen) ? 0 : Math.max(0, (now.getTime() - lastSeen) / 3_600_000);

  const count = eventsForHours(hours);
  if (count === 0) return [];

  const applied: AppliedLife[] = [];
  const pool = persona.lifeEvents;

  for (let offset = 0; offset < count; offset += 1) {
    const at = new Date(now.getTime() - (count - 1 - offset) * 12 * 3_600_000);
    const on = dayKey(at);
    const pick = pool[(hash(`${persona.slug}:${on}:${offset}`) + offset) % pool.length];
    if (!pick) continue;

    const inserted = db
      .prepare(
        'insert or ignore into life_events (persona_slug, title, detail, happened_on, applied) values (?, ?, ?, ?, ?)',
      )
      .run(persona.slug, pick.title, pick.detail, on, 1);

    // Повтор того же дня уже был применён — настроение второй раз не двигаем.
    if (Number(inserted.changes) === 0) continue;

    recordMoodEvent(persona, {
      kind: 'life',
      title: pick.title,
      detail: pick.detail,
      dValence: pick.dValence,
      dArousal: pick.dArousal,
      source: 'life',
    });

    appendMessage({
      persona,
      sessionId,
      role: 'character',
      kind: 'note',
      content: pick.detail,
      meta: { title: pick.title, happenedOn: on, note: 'жизнь между разговорами' },
    });

    applied.push(pick);
  }

  return applied;
}

export function recentLifeEvents(
  persona: PersonaCard,
  limit = 4,
): Array<{ title: string; detail: string; happened_on: string }> {
  const db = openDatabase();
  if (!db) return [];
  return db
    .prepare(
      'select title, detail, happened_on from life_events where persona_slug = ? order by id desc limit ?',
    )
    .all(persona.slug, limit) as unknown as Array<{
    title: string;
    detail: string;
    happened_on: string;
  }>;
}

export function hoursAway(persona: PersonaCard): number {
  return Math.round(hoursSinceLastSeen(persona) * 10) / 10;
}
