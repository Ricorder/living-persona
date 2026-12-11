import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { PersonaCard } from '@lp/contracts';
import { PersonaCardSchema } from '@lp/contracts';
import glebDorohov from '../data/gleb-dorohov.json';

// Базовая карточка вкомпилирована: она одинакова в сборке, в тестах и на сервере
// и не зависит от того, откуда запущен процесс.
const BASE_CARDS: readonly PersonaCard[] = [glebDorohov].map((raw, index) =>
  parseCard(raw, `базовая карточка №${index + 1}`),
);

// Сюда можно положить новую карточку без пересборки. Путь берётся относительно
// каталога процесса: у сервера Next это apps/web.
export function localCatalogDir(): string {
  const configured = process.env.LP_PERSONA_LOCAL_DIR ?? 'data/personas';
  // Каталог появляется в рантайме. Без turbopackIgnore Turbopack трактует путь как
  // динамический и тянет в standalone весь исходник проекта.
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), configured);
}

interface CacheEntry {
  signature: string;
  cards: readonly PersonaCard[];
}

let cache: CacheEntry | null = null;

export function parseCard(raw: unknown, source: string): PersonaCard {
  const parsed = PersonaCardSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue ? `${issue.path.join('.')}: ${issue.message}` : 'неизвестная ошибка';
    throw new Error(`Карточка персонажа ${source} не прошла проверку схемы — ${where}`);
  }
  return parsed.data;
}

async function directorySignature(dir: string): Promise<string> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return `${dir}:missing`;
  }

  const parts: string[] = [];
  for (const name of names.filter((item) => item.endsWith('.json')).sort()) {
    const file = path.join(dir, name);
    try {
      const info = await stat(file);
      parts.push(`${file}:${info.size}:${info.mtimeMs}`);
    } catch {
      parts.push(`${file}:missing`);
    }
  }
  return parts.join('|');
}

export async function loadPersonas(): Promise<readonly PersonaCard[]> {
  const dir = localCatalogDir();
  const signature = await directorySignature(dir);

  if (cache && cache.signature === signature) return cache.cards;

  const bySlug = new Map<string, PersonaCard>(BASE_CARDS.map((card) => [card.slug, card]));

  let names: string[] = [];
  try {
    names = await readdir(dir);
  } catch {
    names = [];
  }

  for (const name of names.filter((item) => item.endsWith('.json')).sort()) {
    const text = await readFile(path.join(dir, name), 'utf8');
    const card = parseCard(JSON.parse(text), name);
    bySlug.set(card.slug, card);
  }

  const cards = [...bySlug.values()];
  cache = { signature, cards };
  return cards;
}

export function resetCatalogCache(): void {
  cache = null;
}
