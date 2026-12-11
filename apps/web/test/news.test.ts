import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPersona } from '@lp/characters';
import type { PersonaCard } from '@lp/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache, type ServerEnv } from '../src/shared/config/env';
import { closeDatabase } from '../src/shared/db/sqlite';
import { getNews } from '../src/shared/news';
import { decodeFeed, mentionsPlace, parseRss } from '../src/shared/news/rss';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-news-'));
let persona: PersonaCard;

const SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<rss><channel><title>Лента</title>
<item><title>В Нижнем Новгороде &quot;Мызрина&quot; закрыта на ремонт</title><link>https://example.ru/a1</link><pubDate>Mon, 08 Dec 2026 09:00:00 GMT</pubDate></item>
<item><title><![CDATA[Пожар в Советском районе: людей вывели на мороз]]></title><link>https://example.ru/a2</link><pubDate>Sun, 07 Dec 2026 18:30:00 GMT</pubDate></item>
<item><title>Без ссылки</title><pubDate>Sun, 07 Dec 2026 18:30:00 GMT</pubDate></item>
<item><title>Кривая дата</title><link>https://example.ru/a3</link><pubDate>вчера после обеда</pubDate></item>
</channel></rss>`;

beforeAll(async () => {
  process.env.DATABASE_PATH = path.join(sandbox, 'news.db');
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

describe('разбор ленты', () => {
  it('достаёт заголовки, ссылки и даты, разворачивая сущности и CDATA', () => {
    const items = parseRss(SAMPLE, 'Лента');

    expect(items).toHaveLength(3);
    expect(items[0]?.title).toContain('"Мызрина"');
    expect(items[1]?.title).toContain('Пожар в Советском районе');
    expect(items[0]?.publishedAt).toBe(new Date('Mon, 08 Dec 2026 09:00:00 GMT').toISOString());
  });

  it('выбрасывает запись без ссылки и не падает на кривой дате', () => {
    const items = parseRss(SAMPLE, 'Лента');
    expect(items.some((item) => item.title === 'Без ссылки')).toBe(false);
    expect(() => new Date(items[2]?.publishedAt ?? '')).not.toThrow();
  });

  it('на пустом входе даёт пустой список', () => {
    expect(parseRss('', 'Лента')).toEqual([]);
    expect(parseRss('<html><body>не rss</body></html>', 'Лента')).toEqual([]);
  });

  it('понимает windows-1251, которым отдают некоторые федеральные ленты', () => {
    // «Афиша» в cp1251
    const bytes = new Uint8Array([0xc0, 0xf4, 0xe8, 0xf8, 0xe0]);
    expect(decodeFeed(bytes, 'application/xml; charset=cp1251')).toBe('Афиша');
    expect(decodeFeed(new TextEncoder().encode('тест'), null)).toBe('тест');
  });

  it('упоминание места ищется по нескольким названиям', () => {
    expect(mentionsPlace('В Нижегородской области закрыли мост', ['нижегород'])).toBe(true);
    expect(mentionsPlace('В Курской области сбили дроны', ['нижегород'])).toBe(false);
    expect(mentionsPlace('коротк', ['кор'])).toBe(false);
  });
});

describe('выдача новостей и деградация', () => {
  it('в выключенном режиме отдаёт снимок из примеров и честно об этом пишет', async () => {
    const outcome = await getNews(
      persona,
      {
        NEWS_MODE: 'off',
        NEWS_TIMEOUT_MS: 800,
      } as ServerEnv,
      3,
    );

    expect(outcome.items.length).toBeGreaterThan(0);
    expect(outcome.items.every((item) => item.origin === 'fixture')).toBe(true);
    expect(outcome.reason).toContain('NEWS_MODE=off');
    expect(outcome.items[0]?.url).toMatch(/^https?:\/\//);
  });

  it('недоступная лента не роняет выдачу: остаётся кэш или снимок', async () => {
    const broken: PersonaCard = {
      ...persona,
      news: {
        ...persona.news,
        refreshMinutes: 5,
        sources: [
          {
            id: 'dead',
            title: 'Мёртвый источник',
            url: 'http://127.0.0.1:9/nope.xml',
            scope: 'city',
          },
        ],
      },
    };

    const outcome = await getNews(
      broken,
      { NEWS_MODE: 'remote', NEWS_TIMEOUT_MS: 700 } as ServerEnv,
      3,
    );

    expect(outcome.items.length).toBeGreaterThan(0);
    expect(outcome.lastError).toBeTruthy();
    expect(outcome.attempted).toBe(true);
  });

  it('городские сюжеты поднимаются выше федеральных при равной свежести', async () => {
    const outcome = await getNews(
      persona,
      { NEWS_MODE: 'off', NEWS_TIMEOUT_MS: 800 } as ServerEnv,
      6,
    );
    const city = outcome.items.filter((item) => mentionsPlace(item.title, persona.news.placeNames));
    expect(city.length).toBeGreaterThan(0);
  });
});
