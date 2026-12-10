import { toChatMessages } from '@/shared/db/message-mapping';
import { clearMessages, listMessages } from '@/shared/db/sqlite';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug)) return json(400, { error: `Недопустимый slug: ${slug}` });

  try {
    const rows = await listMessages(slug);
    return Response.json({ messages: toChatMessages(rows), source: 'db' });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return json(503, { error: `История недоступна: ${reason}`, messages: [], source: 'none' });
  }
}

export async function DELETE(_request: Request, context: RouteContext): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug)) return json(400, { error: `Недопустимый slug: ${slug}` });

  try {
    const deleted = await clearMessages(slug);
    return Response.json({ deleted });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return json(503, { error: `Не удалось очистить историю: ${reason}` });
  }
}
