import { getPersona } from '@lp/characters';
import { toChatMessages } from '@/shared/db/message-mapping';
import { clearTranscript, listTranscript } from '@/shared/state/conversation';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug)) {
    return Response.json({ error: `Недопустимый slug: ${slug}`, messages: [] }, { status: 400 });
  }

  const persona = await getPersona(slug);
  if (!persona)
    return Response.json({ error: 'Персонаж не найден', messages: [] }, { status: 404 });

  try {
    // Возвращаем всё, включая отметки о жизни между разговорами и стадиях историй:
    // пользователю важно видеть, что произошло, пока его не было.
    const rows = listTranscript(persona, 40).map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      created_at: row.created_at,
      kind: row.kind,
      meta: row.meta,
      session_id: row.session_id,
    }));

    return Response.json(
      { messages: toChatMessages(rows), source: 'db' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `История недоступна: ${reason}`, messages: [] }, { status: 503 });
  }
}

export async function DELETE(_request: Request, context: RouteContext): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug))
    return Response.json({ error: `Недопустимый slug: ${slug}` }, { status: 400 });

  const persona = await getPersona(slug);
  if (!persona) return Response.json({ error: 'Персонаж не найден' }, { status: 404 });

  try {
    return Response.json({ deleted: clearTranscript(persona) });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Не удалось очистить историю: ${reason}` }, { status: 503 });
  }
}
