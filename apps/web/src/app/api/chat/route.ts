import { buildSystemPrompt, formatRetrievedFacts, getCharacter } from '@lp/characters';
import {
  ChatRequestSchema,
  type ChatStreamEvent,
  MAX_HISTORY_MESSAGES,
  MAX_USER_INPUT_CHARS,
} from '@lp/contracts';
import { createChatProvider } from '@/shared/ai';
import { retrieveFacts } from '@/shared/ai/fact-index';
import { getServerEnv } from '@/shared/config/env';
import { appendMessage } from '@/shared/db/sqlite';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(400, { error: 'Тело запроса не является корректным JSON' });
  }

  const parsed = ChatRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json(400, {
      error: `Некорректный запрос: ${issue ? `${issue.path.join('.')}: ${issue.message}` : 'неизвестная ошибка'}`,
    });
  }

  const character = await getCharacter(parsed.data.characterSlug);
  if (!character) {
    return json(404, { error: `Персонаж не найден: ${parsed.data.characterSlug}` });
  }

  const turns = parsed.data.messages
    .slice(-MAX_HISTORY_MESSAGES)
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, MAX_USER_INPUT_CHARS),
    }))
    .filter((message) => message.content.trim().length > 0);

  if (turns.length === 0) {
    return json(400, { error: 'Пустое сообщение — нечего передавать персонажу' });
  }

  const env = getServerEnv();
  const provider = createChatProvider(env);

  const lastUserContent = [...turns].reverse().find((turn) => turn.role === 'user')?.content ?? '';
  const retrieval = await retrieveFacts(env, character, lastUserContent);
  const system = buildSystemPrompt(character, { includeFacts: retrieval.mode === 'off' });
  const trailingContext = formatRetrievedFacts(retrieval.entries) || null;

  // История пишется в базу сквозняком: сбой базы не должен ронять диалог.
  await appendMessage(character.slug, 'user', lastUserContent).catch(() => undefined);

  const encoder = new TextEncoder();
  const startedAt = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent): void => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      send({
        type: 'meta',
        characterSlug: character.slug,
        model: provider.model,
        retrieval: { mode: retrieval.mode, facts: retrieval.entries.length },
      });

      let content = '';
      let tokens: number | null = null;
      try {
        for await (const chunk of provider.stream({
          characterSlug: character.slug,
          system,
          turns,
          trailingContext,
          maxTokens: env.LLM_MAX_TOKENS,
          temperature: env.LLM_TEMPERATURE,
          timeoutMs: env.LLM_TIMEOUT_MS,
        })) {
          if (chunk.tokens !== undefined) tokens = chunk.tokens;
          if (chunk.text.length === 0) continue;
          content += chunk.text;
          send({ type: 'delta', text: chunk.text });
        }

        if (content.trim().length === 0) {
          send({
            type: 'error',
            message: `Модель ${provider.model} вернула пустой ответ. Проверьте, что модель скачана: ollama list`,
          });
        } else {
          send({ type: 'done', content, tokens, durationMs: Date.now() - startedAt });
          await appendMessage(character.slug, 'character', content).catch(() => undefined);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Неизвестная ошибка генерации ответа';
        send({ type: 'error', message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
