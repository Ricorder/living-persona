import type { PersonaCard } from '@lp/contracts';
import type { ServerEnv } from '@/shared/config/env';
import { openDatabase } from '@/shared/db/sqlite';
import { getParams, topicsRanked } from '@/shared/state/params';
import snapshot from './fixtures/news-snapshot.json';
import { decodeFeed, mentionsPlace, parseRss, type RssItem } from './rss';

export interface NewsBrief {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  /** remote — пришло из ленты сейчас, cache — из последнего успешного захода, fixture — снимок. */
  origin: 'remote' | 'cache' | 'fixture';
  publishedLabel: string;
}

export interface NewsOutcome {
  items: NewsBrief[];
  attempted: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  /** Почему показывается именно это: важно для честного интерфейса. */
  reason: string;
}

interface NewsRow {
  external_id: string;
  title: string;
  url: string;
  source: string;
  published_at: string;
  origin: string;
}

const CITY_WORDS = ['нижегород', 'нижний новгород', 'област', 'волжск', 'район', 'метро', 'мост'];

function shortLabel(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return 'дата не указана';
  const hours = Math.max(0, Math.round((Date.now() - at) / 3_600_000));
  if (hours < 1) return 'только что';
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  return days <= 1 ? 'вчера' : `${days} дн. назад`;
}

function scoreItem(item: NewsRow, persona: PersonaCard, topics: Array<[string, number]>): number {
  const at = Date.parse(item.published_at);
  const ageHours = Number.isNaN(at) ? 96 : Math.max(0, (Date.now() - at) / 3_600_000);
  const recency = Math.max(0, 1 - ageHours / 72);
  const cityHit = mentionsPlace(item.title, [...CITY_WORDS, ...persona.news.placeNames]) ? 0.45 : 0;

  // Релевантность берётся из весов тем, которые двигает адаптация: чем чаще тема
  // в разговорах, тем выше её новости поднимаются.
  let topicHit = 0;
  const lower = item.title.toLowerCase();
  for (const [name, weight] of topics) {
    const word = name.toLowerCase().split(' ')[0] ?? '';
    if (word.length > 3 && lower.includes(word)) topicHit = Math.max(topicHit, weight);
  }

  return recency + cityHit + topicHit * 0.5 + (item.origin === 'remote' ? 0.15 : 0);
}

function toBrief(row: NewsRow, origin: NewsBrief['origin']): NewsBrief {
  return {
    id: row.external_id,
    title: row.title,
    url: row.url,
    source: row.source,
    publishedAt: row.published_at,
    origin,
    publishedLabel: shortLabel(row.published_at),
  };
}

function readCache(persona: PersonaCard): NewsRow[] {
  const db = openDatabase();
  if (!db) return [];
  return db
    .prepare(
      'select external_id, title, url, source, published_at, origin from news_items where persona_slug = ? order by published_at desc limit 60',
    )
    .all(persona.slug) as unknown as NewsRow[];
}

function ensureFixture(persona: PersonaCard): void {
  const db = openDatabase();
  if (!db) return;

  const items = (snapshot.items ?? []) as Array<{
    external_id: string;
    title: string;
    url: string;
    source: string;
    published_at: string;
  }>;

  for (const item of items) {
    db.prepare(
      'insert or ignore into news_items (persona_slug, external_id, title, url, source, published_at, origin) values (?, ?, ?, ?, ?, ?, ?)',
    ).run(
      persona.slug,
      item.external_id,
      item.title,
      item.url,
      item.source,
      item.published_at,
      'fixture',
    );
  }
}

async function fetchSource(
  source: PersonaCard['news']['sources'][number],
  timeoutMs: number,
): Promise<RssItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(source.url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; living-persona/0.1; prototype news reader)',
      },
    });
    if (!response.ok) throw new Error(`${source.id}: HTTP ${response.status}`);

    const bytes = new Uint8Array(await response.arrayBuffer());
    return parseRss(decodeFeed(bytes, response.headers.get('content-type')), source.title);
  } finally {
    clearTimeout(timer);
  }
}

function noteState(
  persona: PersonaCard,
  patch: { attempted?: boolean; success?: boolean; error?: string | null },
): void {
  const db = openDatabase();
  if (!db) return;

  const now = new Date().toISOString();
  db.prepare('insert or ignore into news_state (persona_slug) values (?)').run(persona.slug);

  if (patch.attempted) {
    db.prepare('update news_state set last_attempt_at = ? where persona_slug = ?').run(
      now,
      persona.slug,
    );
  }
  if (patch.success) {
    db.prepare(
      'update news_state set last_success_at = ?, last_error = null where persona_slug = ?',
    ).run(now, persona.slug);
  }
  if (patch.error !== undefined) {
    db.prepare('update news_state set last_error = ? where persona_slug = ?').run(
      patch.error,
      persona.slug,
    );
  }
}

function stateOf(persona: PersonaCard): {
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
} {
  const db = openDatabase();
  if (!db) return { last_attempt_at: null, last_success_at: null, last_error: null };
  const row = db
    .prepare(
      'select last_attempt_at, last_success_at, last_error from news_state where persona_slug = ?',
    )
    .get(persona.slug) as Record<string, string | null> | undefined;
  return {
    last_attempt_at: row?.last_attempt_at ?? null,
    last_success_at: row?.last_success_at ?? null,
    last_error: row?.last_error ?? null,
  };
}

function needsRefresh(persona: PersonaCard, state: { last_success_at: string | null }): boolean {
  if (!state.last_success_at) return true;
  const at = Date.parse(state.last_success_at);
  if (Number.isNaN(at)) return true;
  return Date.now() - at > persona.news.refreshMinutes * 60_000;
}

/**
 * Новости персонажа. Внешний сервис никогда не может уронить разговор: при сбое
 * отдаётся последний успешный кэш, а если кэша нет — снимок из fixtures.
 */
export async function getNews(
  persona: PersonaCard,
  env: ServerEnv,
  limit = 4,
): Promise<NewsOutcome> {
  const state = stateOf(persona);
  const topics = topicsRanked(persona);
  let attempted = false;
  let lastError = state.last_error;

  if (env.NEWS_MODE === 'remote' && needsRefresh(persona, state)) {
    attempted = true;
    noteState(persona, { attempted: true });
    const errors: string[] = [];
    let stored = 0;

    for (const source of persona.news.sources) {
      try {
        const items = await fetchSource(source, env.NEWS_TIMEOUT_MS);
        const db = openDatabase();
        if (!db) break;

        for (const item of items.slice(0, 12)) {
          db.prepare(
            'insert or ignore into news_items (persona_slug, external_id, title, url, source, published_at, fetched_at, origin) values (?, ?, ?, ?, ?, ?, ?, ?)',
          ).run(
            persona.slug,
            `${source.id}:${item.link}`,
            item.title,
            item.link,
            item.sourceTitle,
            item.publishedAt,
            new Date().toISOString(),
            'remote',
          );
          stored += 1;
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    if (stored > 0) {
      noteState(persona, { success: true });
      lastError = null;
    } else {
      lastError = errors.join('; ') || 'ленты не верли ни одной записи';
      noteState(persona, { error: lastError });
    }
  }

  const cache = readCache(persona);
  const ranked = [...cache].sort(
    (a, b) => scoreItem(b, persona, topics) - scoreItem(a, persona, topics),
  );

  if (ranked.length > 0) {
    const hasRemote = ranked.some((row) => row.origin === 'remote');
    return {
      items: ranked
        .slice(0, limit)
        .map((row) => toBrief(row, row.origin === 'remote' ? 'remote' : 'cache')),
      attempted,
      lastSuccessAt: state.last_success_at,
      lastError,
      reason:
        env.NEWS_MODE === 'fixture'
          ? 'NEWS_MODE=fixture: лента читается из кэша и снимка, сеть не трогается'
          : hasRemote
            ? attempted
              ? 'свежие данные из лент'
              : 'из кэша последнего успешного захода'
            : 'внешние ленты недоступны — показан снимок из примеров данных',
    };
  }

  ensureFixture(persona);
  const fallback = readCache(persona);
  const rankedFallback = [...fallback].sort(
    (a, b) => scoreItem(b, persona, topics) - scoreItem(a, persona, topics),
  );

  return {
    items: rankedFallback.slice(0, limit).map((row) => toBrief(row, 'fixture')),
    attempted,
    lastSuccessAt: null,
    lastError,
    reason:
      env.NEWS_MODE === 'off'
        ? 'внешние источники выключены (NEWS_MODE=off) — показан снимок из примеров данных'
        : 'ни ленты, ни кэш недоступны — показан снимок из примеров данных',
  };
}

export function newsConfigHint(persona: PersonaCard): string {
  return `NEWS_MODE=remote включает настоящие запросы к ${persona.news.sources.map((s) => s.title).join(', ')}`;
}

export function paramsForRanking(persona: PersonaCard) {
  return getParams(persona);
}
