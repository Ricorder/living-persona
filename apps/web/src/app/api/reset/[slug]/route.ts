import { getPersona } from '@lp/characters';
import { z } from 'zod';
import { openDatabase } from '@/shared/db/sqlite';
import { clearTranscript } from '@/shared/state/conversation';
import { forgetFacts } from '@/shared/state/memory';
import { readMood, resetMood } from '@/shared/state/mood';
import { resetParams } from '@/shared/state/params';
import { ensureArcs, listArcs } from '@/shared/state/stories';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const BodySchema = z.object({
  what: z.enum(['params', 'mood', 'memory', 'transcript', 'all']),
});

function resetArcs(personaSlug: string): number {
  const db = openDatabase();
  if (!db) return 0;
  // Пустая строка в SQLite пишется одинарными кавычками: двойные — это имя колонки.
  const result = db
    .prepare(
      "update story_arcs set stage = ?, detail = '', turns_since_progress = 0 where persona_slug = ?",
    )
    .run('seed', personaSlug);
  return Number(result.changes);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug))
    return Response.json({ error: `Недопустимый slug: ${slug}` }, { status: 400 });

  const persona = await getPersona(slug);
  if (!persona) return Response.json({ error: 'Персонаж не найден' }, { status: 404 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: 'Тело запроса не является корректным JSON' }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json(
      {
        error: `Некорректный запрос: ${issue ? `${issue.path.join('.')}: ${issue.message}` : 'неизвестная ошибка'}`,
      },
      { status: 400 },
    );
  }

  const what = parsed.data.what;
  const done: string[] = [];

  if (what === 'params' || what === 'all') {
    resetParams(persona);
    done.push('параметры общения возвращены к значениям из карточки');
  }

  if (what === 'mood' || what === 'all') {
    resetMood(persona);
    done.push('настроение сброшено к базовой линии');
  }

  if (what === 'memory' || what === 'all') {
    forgetFacts(persona);
    resetArcs(persona.slug);
    ensureArcs(persona);
    done.push('сведения о собеседнике стёрты, истории возвращены к заготовкам');
  }

  if (what === 'transcript' || what === 'all') {
    const cleared = clearTranscript(persona);
    done.push(`переписка удалена (${cleared} сообщений)`);
  }

  return Response.json({
    done,
    params: resetParams(persona),
    mood: readMood(persona),
    arcs: listArcs(persona).map((arc) => ({ slug: arc.slug, stage: arc.stage })),
  });
}
