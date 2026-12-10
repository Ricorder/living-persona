import { z } from 'zod';
import { getServerEnv } from '@/shared/config/env';

const DraftRequestSchema = z.object({
  biography: z.string().min(40, 'Биография слишком короткая: нужно хотя бы 40 символов').max(20000),
});

const DRAFT_SYSTEM = [
  'Ты — редактор карточек персонажей для приложения-собеседника.',
  'По присланному биографическому тексту собери JSON-объект карточки. Выведи ТОЛЬКО JSON, без пояснений и без markdown-ограждений.',
  'Поля объекта:',
  '- name: строка, имя персонажа как его принято называть по-русски;',
  '- title: строка, род занятий или титул;',
  '- yearsLabel: строка, годы жизни в человекочитаемом виде;',
  '- born: целое число, год рождения; для лет до нашей эры — отрицательное;',
  '- died: целое число или null, если персонаж вымышлен и «жив»;',
  '- knowledgeCutoff: целое число, год, после которого персонаж ничего не знает (обычно год смерти);',
  '- tagline: строка, одна цепляющая фраза о персонаже;',
  '- greeting: строка, первое приветствие от первого лица в характере, 1–2 предложения;',
  '- persona: строка, 3–5 предложений описания характера и биографической основы, обращение к персонажу на «ты»;',
  '- speechStyle: массив из 4–6 строк, правил манеры речи;',
  '- facts: массив из 10–16 строк, только проверяемые факты, присутствующие в присланном тексте, каждый одной строкой;',
  '- quotes: массив из 2–3 строк, образцов речи от первого лица в характере;',
  '- taboos: массив из 3–4 строк запретов, обязательно включая правило о незнании событий после knowledgeCutoff и запрет признаваться, что персонаж — программа.',
  'Не выдумывай факты, которых нет в тексте. Если текста не хватает для поля, дай правдоподобную нейтральную формулировку только для стилевых полей, но не для facts.',
].join('\n');

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function extractJson(reply: string): unknown {
  const cleaned = reply
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('в ответе модели не найдено JSON-объекта');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(400, { error: 'Тело запроса не является корректным JSON' });
  }

  const parsed = DraftRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json(422, { error: issue ? issue.message : 'Некорректный запрос' });
  }

  const env = getServerEnv();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.LLM_TIMEOUT_MS);

  try {
    const response = await fetch(`${env.OLLAMA_BASE_URL.replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.OLLAMA_MODEL,
        stream: false,
        think: false,
        format: 'json',
        keep_alive: env.OLLAMA_KEEP_ALIVE,
        messages: [
          { role: 'system', content: DRAFT_SYSTEM },
          { role: 'user', content: `Биография для карточки:\n\n${parsed.data.biography}` },
        ],
        options: { temperature: 0.4, num_predict: 2048 },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return json(502, {
        error: `Модель ответила ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
      });
    }

    const data = (await response.json()) as { message?: { content?: string } };
    const reply = data.message?.content ?? '';

    if (reply.trim().length === 0) {
      return json(502, { error: 'Модель вернула пустой ответ' });
    }

    try {
      return Response.json({ draft: extractJson(reply) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return json(502, { error: `Не удалось разобрать ответ модели как JSON: ${reason}` });
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return json(502, { error: `Не удалось получить черновик: ${reason}` });
  } finally {
    clearTimeout(timer);
  }
}
