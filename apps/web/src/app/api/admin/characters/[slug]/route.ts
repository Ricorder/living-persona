import { rm } from 'node:fs/promises';
import path from 'node:path';
import { localCatalogDir, resetCatalogCache } from '@lp/characters';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

interface DeleteRouteContext {
  params: Promise<{ slug: string }>;
}

export async function DELETE(_request: Request, context: DeleteRouteContext): Promise<Response> {
  const { slug } = await context.params;

  if (!SLUG_PATTERN.test(slug)) {
    return json(400, { error: `Недопустимый slug: ${slug}` });
  }

  const dir = localCatalogDir();
  const file = path.join(dir, `${slug}.json`);

  if (path.dirname(file) !== dir) {
    return json(400, { error: `Недопустимый slug: ${slug}` });
  }

  try {
    await rm(file);
  } catch {
    return json(404, {
      error:
        'Локальная карточка не найдена. Базовые карточки из репозитория не удаляются, но их можно перекрыть сохранением карточки с тем же slug.',
    });
  }

  resetCatalogCache();
  return Response.json({ deleted: slug });
}
