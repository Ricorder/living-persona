import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { localCatalogDir, resetCatalogCache } from '@lp/characters';
import type { CharacterCard } from '@lp/contracts';
import { CharacterCardSchema } from '@lp/contracts';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export interface LocalCardSummary {
  slug: string;
  name: string;
  file: string;
  card: CharacterCard;
}

export async function GET(): Promise<Response> {
  const dir = localCatalogDir();
  let names: string[] = [];
  try {
    names = await readdir(dir);
  } catch {
    names = [];
  }

  const cards: LocalCardSummary[] = [];
  for (const name of names.filter((item) => item.endsWith('.json')).sort()) {
    try {
      const text = await readFile(path.join(dir, name), 'utf8');
      const parsed = CharacterCardSchema.safeParse(JSON.parse(text));
      if (parsed.success) {
        cards.push({
          slug: parsed.data.slug,
          name: parsed.data.name,
          file: name,
          card: parsed.data,
        });
      }
    } catch {
      // битый файл пропускаем: админка должна открываться даже при испорченном каталоге
    }
  }

  return Response.json({ dir, cards });
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(400, { error: 'Тело запроса не является корректным JSON' });
  }

  const parsed = CharacterCardSchema.safeParse(payload);
  if (!parsed.success) {
    return json(422, {
      error: 'Карточка не прошла проверку схемы',
      issues: parsed.error.issues
        .slice(0, 10)
        .map((issue) => `${issue.path.join('.') || '(корень)'}: ${issue.message}`),
    });
  }

  const card = parsed.data;
  const dir = localCatalogDir();
  const file = path.join(dir, `${card.slug}.json`);

  // Двойная защита от выхода за каталог: схема уже ограничила slug, но путь
  // всё равно обязан остаться внутри каталога локальных карточек.
  if (path.dirname(file) !== dir) {
    return json(400, { error: `Недопустимый slug: ${card.slug}` });
  }

  try {
    await mkdir(dir, { recursive: true });
    await writeFile(file, `${JSON.stringify(card, null, 2)}\n`, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return json(500, { error: `Не удалось записать карточку: ${reason}` });
  }

  resetCatalogCache();
  return Response.json({ slug: card.slug, file: path.basename(file) });
}
