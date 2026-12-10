import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { CharacterCard } from '@lp/contracts';
import { CharacterCardSchema } from '@lp/contracts';
import adaLovelace from '../data/ada-lovelace.json';
import catherineTheGreat from '../data/catherine-the-great.json';
import cleopatra from '../data/cleopatra.json';
import genghisKhan from '../data/genghis-khan.json';
import leonardoDaVinci from '../data/leonardo-da-vinci.json';
import mozart from '../data/mozart.json';
import peterTheGreat from '../data/peter-the-great.json';
import socrates from '../data/socrates.json';

// Базовый каталог вкомпилирован: он одинаков в сборке, в тестах и на сервере
// и не зависит от того, откуда запущен процесс.
const BASE_CARDS: readonly CharacterCard[] = [
  catherineTheGreat,
  peterTheGreat,
  leonardoDaVinci,
  socrates,
  cleopatra,
  mozart,
  genghisKhan,
  adaLovelace,
].map((raw, index) => parseCard(raw, `базовая карточка №${index + 1}`));

// Сюда админка складывает созданные и отредактированные карточки. Путь берётся
// относительно текущего каталога процесса: у сервера Next это apps/web.
export function localCatalogDir(): string {
  const configured = process.env.LP_CHARACTER_LOCAL_DIR ?? 'data/characters';
  // Каталог создаётся админкой в рантайме. Без turbopackIgnore Turbopack трактует
  // путь как динамический и тянет в standalone весь исходник проекта.
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), configured);
}

interface CacheEntry {
  signature: string;
  cards: readonly CharacterCard[];
}

let cache: CacheEntry | null = null;

function parseCard(raw: unknown, source: string): CharacterCard {
  const parsed = CharacterCardSchema.safeParse(raw);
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

export async function loadCharacters(): Promise<readonly CharacterCard[]> {
  const dir = localCatalogDir();
  const signature = await directorySignature(dir);

  if (cache && cache.signature === signature) return cache.cards;

  const bySlug = new Map<string, CharacterCard>(BASE_CARDS.map((card) => [card.slug, card]));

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
