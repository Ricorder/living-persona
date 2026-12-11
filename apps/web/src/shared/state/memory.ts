import { lexicalScore, tokenize } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { openDatabase } from '@/shared/db/sqlite';

export type FactSubject = 'user' | 'persona' | 'friend';

export interface ExtractedFact {
  subject: FactSubject;
  subjectKey: string;
  claim: string;
  confidence: number;
}

export interface StoredFact extends ExtractedFact {
  id: number;
  updated_at: string;
}

// Извлечение идёт правилами, а не моделью: память обязана накапливаться и в режиме
// записей, и при недоступной Ollama. Модель здесь только мешает — её ответ нельзя
// проверить на воспроизводимость в тестах.
const RULES: ReadonlyArray<{
  subject: FactSubject;
  key: string;
  patterns: ReadonlyArray<RegExp>;
  confidence: number;
}> = [
  {
    subject: 'user',
    key: 'имя',
    patterns: [
      /меня зовут\s+([А-ЯЁ][а-яё-]+)/i,
      /я\s+([А-ЯЁ][а-яё-]+),\s/i,
      /мое имя\s+([А-ЯЁ][а-яё-]+)/i,
    ],
    confidence: 0.9,
  },
  {
    subject: 'user',
    key: 'город',
    patterns: [/жив[уюу]\s+(?:в|во)\s+([А-ЯЁ][а-яё-]+)/i, /приехал[а]?\s+из\s+([А-ЯЁ][а-яё-]+)/i],
    confidence: 0.85,
  },
  {
    subject: 'user',
    key: 'занятие',
    patterns: [
      /(?:я|работаю)\s+(?:кем\s+)?([А-ЯЁ][а-яё-]+(?:\s+[а-яё-]+)?)/i,
      /учусь\s+(?:на|в)\s+([А-ЯЁ][а-яё-]+)/i,
    ],
    confidence: 0.7,
  },
  {
    subject: 'user',
    key: 'возраст',
    patterns: [/мне\s+(\d{1,2})\s*(?:лет|год|года)/i],
    confidence: 0.9,
  },
  {
    subject: 'user',
    key: 'семья',
    patterns: [
      /у меня есть (сын|дочь|жена|муж|мама|папа|бабушка|дедушка)\s*([А-ЯЁ][а-яё-]+)?/i,
      /(?:женат замуж )?взял[а]? (кошку|кота|собаку)\s*([А-ЯЁ][а-яё-]+)?/i,
    ],
    confidence: 0.8,
  },
  {
    subject: 'user',
    key: 'увлечение',
    patterns: [/я люблю\s+([а-яё][^.,;!?]{2,40})/i, /мне нравится\s+([а-яё][^.,;!?]{2,40})/i],
    confidence: 0.75,
  },
  {
    subject: 'user',
    key: 'не любит',
    patterns: [
      /не люблю\s+([а-яё][^.,;!?]{2,40})/i,
      /([а-яё][^.,;!?]{2,40})\s+я не люблю/i,
      /терпеть не могу\s+([а-яё][^.,;!?]{2,40})/i,
    ],
    confidence: 0.75,
  },
];

export function extractFacts(text: string): ExtractedFact[] {
  const found: ExtractedFact[] = [];
  const seen = new Set<string>();

  for (const rule of RULES) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(text);
      if (!match) continue;

      const value = match[0].trim().replace(/\s+/g, ' ');
      if (value.length < 4) continue;

      const key = `${rule.subject}:${rule.key}`;
      if (seen.has(key)) continue;
      seen.add(key);

      found.push({
        subject: rule.subject,
        subjectKey: rule.key,
        claim: value.charAt(0).toUpperCase() + value.slice(1),
        confidence: rule.confidence,
      });
    }
  }

  return found;
}

export function rememberFacts(
  persona: PersonaCard,
  facts: readonly ExtractedFact[],
  sourceMessageId: number | null,
): number {
  const db = openDatabase();
  if (!db || facts.length === 0) return 0;

  const now = new Date().toISOString();
  let stored = 0;

  for (const fact of facts) {
    // Повторное упоминание не плодит дубль, а поднимает уверенность: именно так
    // память адаптируется к разговору, а не просто копит строки.
    const existing = db
      .prepare(
        'select id, confidence from facts where persona_slug = ? and subject = ? and subject_key = ? and claim = ?',
      )
      .get(persona.slug, fact.subject, fact.subjectKey, fact.claim) as
      | { id: number; confidence: number }
      | undefined;

    if (existing) {
      db.prepare(
        'update facts set confidence = min(0.99, confidence + 0.1), updated_at = ? where id = ?',
      ).run(now, existing.id);
      continue;
    }

    db.prepare(
      'insert into facts (persona_slug, subject, subject_key, claim, confidence, source_message_id, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      persona.slug,
      fact.subject,
      fact.subjectKey,
      fact.claim,
      fact.confidence,
      sourceMessageId,
      now,
      now,
    );
    stored += 1;
  }

  return stored;
}

function rowsToFacts(rows: readonly Record<string, unknown>[]): StoredFact[] {
  return rows.map((row) => ({
    id: Number(row.id),
    subject: String(row.subject) as FactSubject,
    subjectKey: String(row.subject_key),
    claim: String(row.claim),
    confidence: Number(row.confidence),
    updated_at: String(row.updated_at),
  }));
}

/**
 * Все сохранённые сведения о собеседнике — их немного, поэтому берём целиком
 * и сортируем по свежести. Для персонажа и друзей выборка идёт по запросу.
 */
export function factsAboutUser(persona: PersonaCard, limit = 12): StoredFact[] {
  const db = openDatabase();
  if (!db) return [];
  return rowsToFacts(
    db
      .prepare(
        'select id, subject, subject_key, claim, confidence, updated_at from facts where persona_slug = ? and subject = ? order by updated_at desc, id desc limit ?',
      )
      .all(persona.slug, 'user', limit) as unknown as Record<string, unknown>[],
  );
}

export function recallFacts(
  persona: PersonaCard,
  query: string,
  subject: FactSubject,
  limit = 4,
): StoredFact[] {
  const db = openDatabase();
  if (!db) return [];

  const all = rowsToFacts(
    db
      .prepare(
        'select id, subject, subject_key, claim, confidence, updated_at from facts where persona_slug = ? and subject = ? order by id desc limit 200',
      )
      .all(persona.slug, subject) as unknown as Record<string, unknown>[],
  );

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return all.slice(0, limit);

  return all
    .map((fact) => ({
      fact,
      score:
        lexicalScore(queryTokens, { id: String(fact.id), text: fact.claim }) +
        fact.confidence * 0.2,
    }))
    .filter((item) => item.score > 0.12)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.fact);
}

export function forgetFacts(persona: PersonaCard, subject?: FactSubject): number {
  const db = openDatabase();
  if (!db) return 0;

  const result = subject
    ? db
        .prepare('delete from facts where persona_slug = ? and subject = ?')
        .run(persona.slug, subject)
    : db.prepare('delete from facts where persona_slug = ?').run(persona.slug);

  return Number(result.changes);
}

export function countFacts(persona: PersonaCard): number {
  const db = openDatabase();
  if (!db) return 0;
  const row = db
    .prepare('select count(*) as c from facts where persona_slug = ?')
    .get(persona.slug) as { c: number | string } | undefined;
  return Number(row?.c ?? 0);
}
