import { getPersona } from '@lp/characters';
import { z } from 'zod';
import { recordMoodEvent } from '@/shared/state/mood';
import { applySignal, getParams, type Signal } from '@/shared/state/params';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const BodySchema = z.object({
  signal: z.enum([
    'shorter',
    'longer',
    'more-initiative',
    'less-initiative',
    'warmer',
    'cooler',
  ] satisfies readonly Exclude<Signal, 'reset'>[]),
});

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
        error: `Некорректный сигнал: ${issue ? `${issue.path.join('.')}: ${issue.message}` : 'неизвестная ошибка'}`,
      },
      { status: 400 },
    );
  }

  const changes = applySignal(persona, parsed.data.signal, 'кнопка обратной связи');
  if (changes.length > 0) {
    recordMoodEvent(persona, {
      kind: 'feedback',
      title: `оценка стиля: ${parsed.data.signal}`,
      detail: changes
        .map((c) => `${c.field}: ${c.before.toFixed(2)} → ${c.after.toFixed(2)}`)
        .join(', '),
      dValence: 0.06,
      dArousal: 0.02,
      source: 'conversation',
    });
  }

  return Response.json({ changes, params: getParams(persona) });
}
