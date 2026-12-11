import { getPersona } from '@lp/characters';
import { getServerEnv } from '@/shared/config/env';
import { getNews } from '@/shared/news';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug))
    return Response.json({ error: `Недопустимый slug: ${slug}` }, { status: 400 });

  const persona = await getPersona(slug);
  if (!persona) return Response.json({ error: 'Персонаж не найден' }, { status: 404 });

  const env = getServerEnv();
  const force = new URL(request.url).searchParams.get('refresh') === '1';
  const news = await getNews(persona, force ? { ...env, NEWS_MODE: 'remote' } : env, 6);

  return Response.json(
    {
      reason: news.reason,
      attempted: news.attempted,
      lastError: news.lastError,
      items: news.items,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
