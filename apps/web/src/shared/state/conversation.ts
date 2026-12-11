import type { PersonaCard } from '@lp/contracts';
import { MAX_HISTORY_MESSAGES } from '@lp/contracts';
import { openDatabase } from '@/shared/db/sqlite';

export interface SessionRow {
  id: number;
  started_at: string;
  last_seen_at: string;
  summary: string;
}

export interface MessageRow {
  id: number;
  role: 'user' | 'character';
  content: string;
  kind: string;
  meta: string | null;
  created_at: string;
  session_id: number | null;
}

/**
 * Сессия = один разговор. Между сессиями у персонажа проходит жизнь, и без границы
 * разговора нельзя показать ни «историю, развившуюся между беседами», ни дрейф
 * настроения: всё это считается от последней встречи.
 */
export interface SessionOpen {
  session: SessionRow;
  /** Новая встреча: именно на ней развиваются истории и подставляются события жизни. */
  isNew: boolean;
}

export function openSession(persona: PersonaCard): SessionOpen | null {
  const db = openDatabase();
  if (!db) return null;

  const now = new Date().toISOString();
  const active = db
    .prepare(
      'select id, started_at, last_seen_at, summary from sessions where persona_slug = ? order by id desc limit 1',
    )
    .get(persona.slug) as unknown as SessionRow | undefined;

  // Свежая встреча — это когда с последнего сообщения прошло больше получаса.
  const lastSeen = active ? Date.parse(active.last_seen_at) : 0;
  if (active && Number.isFinite(lastSeen) && Date.now() - lastSeen < 30 * 60 * 1000) {
    db.prepare('update sessions set last_seen_at = ? where id = ?').run(now, active.id);
    return { session: active, isNew: false };
  }

  const result = db
    .prepare('insert into sessions (persona_slug, started_at, last_seen_at) values (?, ?, ?)')
    .run(persona.slug, now, now);

  return {
    session: {
      id: Number(result.lastInsertRowid),
      started_at: now,
      last_seen_at: now,
      summary: '',
    },
    isNew: true,
  };
}

export function latestSession(persona: PersonaCard): SessionRow | null {
  const db = openDatabase();
  if (!db) return null;
  const row = db
    .prepare(
      'select id, started_at, last_seen_at, summary from sessions where persona_slug = ? order by id desc limit 1',
    )
    .get(persona.slug) as unknown as SessionRow | undefined;
  return row ?? null;
}

export function previousSession(persona: PersonaCard): SessionRow | null {
  const db = openDatabase();
  if (!db) return null;
  const row = db
    .prepare(
      'select id, started_at, last_seen_at, summary from sessions where persona_slug = ? order by id desc limit 1 offset 1',
    )
    .get(persona.slug) as unknown as SessionRow | undefined;
  return row ?? null;
}

export function hoursSinceLastSeen(persona: PersonaCard): number {
  const session = latestSession(persona);
  if (!session) return 0;
  const at = Date.parse(session.last_seen_at);
  if (Number.isNaN(at)) return 0;
  return Math.max(0, (Date.now() - at) / 3_600_000);
}

export function touchSession(sessionId: number): void {
  const db = openDatabase();
  if (!db) return;
  db.prepare('update sessions set last_seen_at = ? where id = ?').run(
    new Date().toISOString(),
    sessionId,
  );
}

export interface AppendInput {
  persona: PersonaCard;
  sessionId: number | null;
  role: 'user' | 'character';
  content: string;
  kind?: 'text' | 'story' | 'news' | 'note';
  meta?: Record<string, unknown> | null;
}

export function appendMessage(input: AppendInput): number | null {
  const db = openDatabase();
  if (!db) return null;

  const result = db
    .prepare(
      'insert into messages (character_slug, session_id, role, kind, content, meta, created_at) values (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      input.persona.slug,
      input.sessionId,
      input.role,
      input.kind ?? 'text',
      input.content,
      input.meta ? JSON.stringify(input.meta) : null,
      new Date().toISOString(),
    );

  return Number(result.lastInsertRowid);
}

/** История для модели: только реплики, в хронологическом порядке, в пределах сессии. */
export function listConversation(
  persona: PersonaCard,
  sessionId: number,
): Array<{ role: 'user' | 'character'; content: string }> {
  const db = openDatabase();
  if (!db) return [];

  const rows = db
    .prepare(
      'select role, content from messages where character_slug = ? and session_id = ? and kind = ? order by id desc limit ?',
    )
    .all(persona.slug, sessionId, 'text', MAX_HISTORY_MESSAGES) as unknown as Array<{
    role: string;
    content: string;
  }>;

  return rows
    .reverse()
    .filter((row) => row.role === 'user' || row.role === 'character')
    .map((row) => ({ role: row.role as 'user' | 'character', content: row.content }));
}

export function listTranscript(persona: PersonaCard, limit = 60): MessageRow[] {
  const db = openDatabase();
  if (!db) return [];

  return db
    .prepare(
      'select id, role, content, kind, meta, created_at, session_id from messages where character_slug = ? order by id desc limit ?',
    )
    .all(persona.slug, limit) as unknown as MessageRow[];
}

export function countUserTurns(persona: PersonaCard, sessionId: number): number {
  const db = openDatabase();
  if (!db) return 0;
  const row = db
    .prepare(
      'select count(*) as c from messages where character_slug = ? and session_id = ? and role = ?',
    )
    .get(persona.slug, sessionId, 'user') as { c: number | string } | undefined;
  return Number(row?.c ?? 0);
}

/**
 * «Начать заново» закрывает и переписку, и сессию: следующий обмен откроет новую
 * встречу, и на ней персонаж сможет рассказать, что у него произошло за это время,
 * а назревшая история — двинуться дальше. Без закрытия сессии развитие историй
 * между разговорами невозможно ни показать, ни проверить.
 */
export function clearTranscript(persona: PersonaCard): number {
  const db = openDatabase();
  if (!db) return 0;
  const result = db.prepare('delete from messages where character_slug = ?').run(persona.slug);
  db.prepare('delete from sessions where persona_slug = ?').run(persona.slug);
  return Number(result.changes);
}
