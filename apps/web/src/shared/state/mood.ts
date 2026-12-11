import type { Emotion, PersonaCard } from '@lp/contracts';
import { openDatabase } from '@/shared/db/sqlite';

export interface Mood {
  valence: number;
  arousal: number;
  label: string;
  cause: string;
  updatedAt: number;
}

export interface MoodDelta {
  kind: string;
  title: string;
  detail?: string;
  dValence: number;
  dArousal: number;
  source: 'life' | 'conversation' | 'news' | 'seed' | 'reset';
}

// Полупериод возврата к базовой линии. Настроение не обязано держаться вечно:
// за 12 часов половина отклонения по тону съедает, за 4 часа — возбуждение.
export const VALENCE_HALF_LIFE_HOURS = 12;
export const AROUSAL_HALF_LIFE_HOURS = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function decayTowards(
  current: number,
  baseline: number,
  hoursPassed: number,
  halfLifeHours: number,
): number {
  if (!Number.isFinite(hoursPassed) || hoursPassed <= 0) return current;
  const factor = 0.5 ** (hoursPassed / halfLifeHours);
  return baseline + (current - baseline) * factor;
}

/** Человекочитаемое имя состояния: интерфейс показывает именно его. */
export function labelFor(valence: number, arousal: number): string {
  if (valence >= 0.45) return arousal >= 0.5 ? 'воодушевлён' : 'доволен';
  if (valence >= 0.12) return arousal >= 0.5 ? 'оживлён' : 'спокоен';
  if (valence > -0.12) return arousal >= 0.5 ? 'на взводе' : 'ровен';
  if (valence > -0.45) return arousal >= 0.5 ? 'раздражён' : 'подавлен';
  return arousal >= 0.5 ? 'зол' : 'тоскливо';
}

/**
 * Настроение -> аффект портрета. Это разные слои: аффектов у процедурного лица
 * шесть, и они рисуются, а настроение — число с причиной и сроком жизни.
 */
export function emotionFor(valence: number, arousal: number): Emotion {
  if (valence >= 0.35) return 'joy';
  if (valence <= -0.45) return 'sorrow';
  if (valence <= -0.12) return 'stern';
  if (arousal >= 0.7) return 'surprise';
  if (valence <= 0.12 && arousal < 0.5) return 'thought';
  return 'neutral';
}

export function hoursBetween(nowMs: number, thenMs: number): number {
  const diff = (nowMs - thenMs) / 3_600_000;
  return Number.isFinite(diff) ? Math.max(0, diff) : 0;
}

function rowToMood(row: Record<string, unknown> | undefined): Mood | null {
  if (!row) return null;
  const updatedAt = Date.parse(String(row.updated_at ?? ''));
  return {
    valence: Number(row.valence),
    arousal: Number(row.arousal),
    label: String(row.label ?? ''),
    cause: String(row.cause ?? ''),
    updatedAt: Number.isNaN(updatedAt) ? Date.now() : updatedAt,
  };
}

function ensureRow(persona: PersonaCard): ReturnType<typeof openDatabase> {
  const db = openDatabase();
  if (!db) return null;

  db.prepare(
    'insert or ignore into mood_state (persona_slug, valence, arousal, label, cause, updated_at) values (?, ?, ?, ?, ?, ?)',
  ).run(
    persona.slug,
    persona.moodBaseline.valence,
    persona.moodBaseline.arousal,
    labelFor(persona.moodBaseline.valence, persona.moodBaseline.arousal),
    'начальное состояние из карточки',
    new Date().toISOString(),
  );

  return db;
}

/** Текущее настроение с уже применённым затуханием: состояние не «застревает». */
export function readMood(persona: PersonaCard): Mood | null {
  const db = ensureRow(persona);
  if (!db) return null;

  const stored = rowToMood(
    db
      .prepare(
        'select valence, arousal, label, cause, updated_at from mood_state where persona_slug = ?',
      )
      .get(persona.slug) as Record<string, unknown> | undefined,
  );
  if (!stored) return null;

  const hours = hoursBetween(Date.now(), stored.updatedAt);
  const valence = decayTowards(
    stored.valence,
    persona.moodBaseline.valence,
    hours,
    VALENCE_HALF_LIFE_HOURS,
  );
  const arousal = decayTowards(
    stored.arousal,
    persona.moodBaseline.arousal,
    hours,
    AROUSAL_HALF_LIFE_HOURS,
  );
  const label = labelFor(valence, arousal);

  if (Math.abs(valence - stored.valence) > 0.001 || Math.abs(arousal - stored.arousal) > 0.001) {
    db.prepare(
      'update mood_state set valence = ?, arousal = ?, label = ?, updated_at = ? where persona_slug = ?',
    ).run(valence, arousal, label, new Date().toISOString(), persona.slug);
  }

  return { valence, arousal, label, cause: stored.cause, updatedAt: Date.now() };
}

/**
 * Событие -> настроение. Каждая правка состояния обязательно оставляет запись
 * с причиной и значениями до и после: без этого связь «событие изменило настроение»
 * была бы словами, а не данными.
 */
export function recordMoodEvent(persona: PersonaCard, event: MoodDelta): Mood | null {
  const db = ensureRow(persona);
  if (!db) return null;

  const current = readMood(persona);
  if (!current) return null;

  const after = {
    valence: clamp(current.valence + event.dValence, -1, 1),
    arousal: clamp(current.arousal + event.dArousal, 0, 1),
  };
  const label = labelFor(after.valence, after.arousal);
  const now = new Date().toISOString();

  db.prepare(
    'insert into mood_events (persona_slug, kind, title, detail, delta_valence, delta_arousal, before_valence, before_arousal, after_valence, after_arousal, source, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    persona.slug,
    event.kind,
    event.title,
    event.detail ?? '',
    event.dValence,
    event.dArousal,
    current.valence,
    current.arousal,
    after.valence,
    after.arousal,
    event.source,
    now,
  );

  db.prepare(
    'update mood_state set valence = ?, arousal = ?, label = ?, cause = ?, updated_at = ? where persona_slug = ?',
  ).run(after.valence, after.arousal, label, event.title, now, persona.slug);

  return { ...after, label, cause: event.title, updatedAt: Date.now() };
}

export interface MoodEventRow {
  id: number;
  kind: string;
  title: string;
  detail: string;
  delta_valence: number;
  delta_arousal: number;
  before_valence: number;
  after_valence: number;
  source: string;
  created_at: string;
}

export function recentMoodEvents(persona: PersonaCard, limit = 8): MoodEventRow[] {
  const db = openDatabase();
  if (!db) return [];

  return db
    .prepare(
      'select id, kind, title, detail, delta_valence, delta_arousal, before_valence, after_valence, source, created_at from mood_events where persona_slug = ? order by id desc limit ?',
    )
    .all(persona.slug, limit) as unknown as MoodEventRow[];
}

export function resetMood(persona: PersonaCard): Mood | null {
  const db = ensureRow(persona);
  if (!db) return null;

  const now = new Date().toISOString();
  const { valence, arousal } = persona.moodBaseline;
  db.prepare(
    'update mood_state set valence = ?, arousal = ?, label = ?, cause = ?, updated_at = ? where persona_slug = ?',
  ).run(valence, arousal, labelFor(valence, arousal), 'сброшено владельцем', now, persona.slug);
  recordMoodEvent(persona, {
    kind: 'reset',
    title: 'настроение сброшено к базовому',
    dValence: 0,
    dArousal: 0,
    source: 'reset',
  });

  return {
    valence,
    arousal,
    label: labelFor(valence, arousal),
    cause: 'сброшено владельцем',
    updatedAt: Date.now(),
  };
}
