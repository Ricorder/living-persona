import {
  buildContextBlock,
  buildSystemPrompt,
  formatRetrievedFacts,
  getPersona,
} from '@lp/characters';
import {
  ChatRequestSchema,
  type ChatStreamEvent,
  MAX_USER_INPUT_CHARS,
  type MoodReport,
} from '@lp/contracts';
import { createChatProvider } from '@/shared/ai';
import { retrieveFacts } from '@/shared/ai/fact-index';
import { getServerEnv } from '@/shared/config/env';
import { getNews } from '@/shared/news';
import {
  appendMessage,
  listConversation,
  openSession,
  touchSession,
} from '@/shared/state/conversation';
import { applyElapsedLife } from '@/shared/state/life';
import { extractFacts, factsAboutUser, rememberFacts } from '@/shared/state/memory';
import { emotionFor, readMood, recordMoodEvent } from '@/shared/state/mood';
import { getParams } from '@/shared/state/params';
import { readConversationSignals } from '@/shared/state/signals';
import { bumpArcTurns, ensureArcs, openStoryLines, progressDueArc } from '@/shared/state/stories';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function ageLabel(ms: number): string {
  const hours = Math.round(ms / 3_600_000);
  if (hours < 1) return 'меньше часа';
  if (hours < 24) return `${hours} ч`;
  return `${Math.round(hours / 24)} сут`;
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

  const persona = await getPersona(parsed.data.personaSlug);
  if (!persona) return json(404, { error: `Персонаж не найден: ${parsed.data.personaSlug}` });

  const message = parsed.data.message.slice(0, MAX_USER_INPUT_CHARS).trim();
  if (message.length === 0)
    return json(400, { error: 'Пустое сообщение — нечего передавать персонажу' });

  const env = getServerEnv();
  const provider = createChatProvider(env);

  // --- сессия и жизнь между разговорами ---
  const opened = openSession(persona);
  const session = opened?.session ?? null;
  const isNewSession = opened?.isNew ?? false;
  ensureArcs(persona);

  // События жизни и развитие историй происходят МЕЖДУ разговорами: на новой встрече,
  // а не на каждой реплике. Иначе лента за один разговор заваливается отметками,
  // а настроение упирается в границу шкалы.
  const lived = session && isNewSession ? applyElapsedLife(persona, session.id) : [];

  // --- память: что нового узнали о собеседнике ---
  const userMessageId = appendMessage({
    persona,
    sessionId: session?.id ?? null,
    role: 'user',
    content: message,
  });
  const remembered = session ? rememberFacts(persona, extractFacts(message), userMessageId) : 0;

  // --- настроение: сигналы разговора и назревшая история ---
  const signals = readConversationSignals(persona, message);
  for (const event of signals.mood) recordMoodEvent(persona, event);

  const storyProgress = session && isNewSession ? progressDueArc(persona, session.id) : null;
  if (session) bumpArcTurns(persona);

  const mood = readMood(persona);
  const params = getParams(persona);
  const news = await getNews(persona, env, 3);

  const moodReport: MoodReport = mood
    ? {
        label: mood.label,
        valence: Math.round(mood.valence * 100) / 100,
        arousal: Math.round(mood.arousal * 100) / 100,
        cause: mood.cause,
        emotion: emotionFor(mood.valence, mood.arousal),
      }
    : {
        label: 'известно только из карточки',
        valence: 0,
        arousal: 0,
        cause: 'база недоступна',
        emotion: 'neutral',
      };

  // --- слои промпта ---
  const conversation = session ? listConversation(persona, session.id) : [];
  const retrieval = await retrieveFacts(env, persona, message);
  const system = buildSystemPrompt(persona, params);

  const context = buildContextBlock({
    mood: mood
      ? {
          label: mood.label,
          valence: mood.valence,
          arousal: mood.arousal,
          cause: mood.cause,
          age: ageLabel(Date.now() - mood.updatedAt),
        }
      : null,
    memory: {
      aboutUser: factsAboutUser(persona).map(
        (fact) => `${fact.claim} (уверенность ${fact.confidence.toFixed(2)})`,
      ),
      personaEvents: [
        ...lived.map((event) => `${event.title}: ${event.detail}`),
        ...(storyProgress?.applied
          ? [`${storyProgress.arc.title} — новая стадия: ${storyProgress.detail}`]
          : []),
      ],
      friendThreads: persona.friends.map((friend) => `${friend.name}: ${friend.thread}`),
      openStories: openStoryLines(persona),
    },
    news: news.items.map((item) => ({
      headline: item.title,
      source: `${item.source}${item.origin === 'fixture' ? ' (пример данных)' : ''}`,
      url: item.url,
      publishedLabel: item.publishedLabel,
    })),
  });

  const trailing = [formatRetrievedFacts(retrieval.entries), context]
    .filter((part) => part.length > 0)
    .join('\n\n');

  // Наблюдаемость: что именно ушло в модель. Без этого «модель не помнит имя»
  // остаётся догадкой — нельзя отличить потерю данных от игнорирования их моделью.
  if (env.LLM_DEBUG_PROMPT) {
    console.log(
      JSON.stringify(
        {
          persona: persona.slug,
          systemTokensEstimate: Math.round(system.length / 3.5),
          trailingTokensEstimate: Math.round(trailing.length / 3.5),
          turns: conversation.length,
          system,
          trailing,
        },
        null,
        1,
      ),
    );
  }

  const encoder = new TextEncoder();
  const startedAt = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent): void => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      send({
        type: 'meta',
        personaSlug: persona.slug,
        model: provider.model,
        retrieval: { mode: retrieval.mode, entries: retrieval.entries.length },
        mood: moodReport,
        signals: signals.read,
        topics: signals.topics,
      });

      // Что произошло, пока пользователя не было, и как двинулась история:
      // отправляем до ответа, чтобы лента показывала это сразу, а не после перезагрузки.
      for (const event of lived) {
        send({ type: 'note', kind: 'note', title: event.title, content: event.detail });
      }
      if (storyProgress?.applied) {
        send({
          type: 'note',
          kind: 'story',
          title: `${storyProgress.arc.title}: ${storyProgress.stageLabel}`,
          content: storyProgress.detail,
        });
      }
      if (storyProgress && !storyProgress.applied && storyProgress.blockedBy) {
        send({
          type: 'note',
          kind: 'story',
          title: `${storyProgress.arc.title}: развитие остановлено`,
          content: `Новая стадия не записана — ${storyProgress.blockedBy}. История осталась на прежней стадии, чтобы не противоречить уже сохранённым событиям.`,
        });
      }

      let content = '';
      let tokens: number | null = null;

      try {
        for await (const chunk of provider.stream({
          personaSlug: persona.slug,
          system,
          turns: conversation,
          trailingContext: trailing || null,
          maxTokens: env.LLM_MAX_TOKENS,
          contextTokens: env.LLM_CONTEXT_TOKENS,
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
            message: `Модель ${provider.model} вернула пустой ответ. Проверьте сервер моделей или включите LLM_PROVIDER=replay.`,
          });
        } else {
          send({ type: 'done', content, tokens, durationMs: Date.now() - startedAt });
          appendMessage({ persona, sessionId: session?.id ?? null, role: 'character', content });
        }
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : 'Неизвестная ошибка генерации ответа';
        send({ type: 'error', message: detail });
      } finally {
        if (session) touchSession(session.id);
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
      'X-Chat-State': encodeURIComponent(
        JSON.stringify({
          sessionId: session?.id ?? null,
          remembered,
          lived: lived.length,
          signals: signals.read.length,
          story: storyProgress?.applied ? storyProgress.arc.stage : null,
          news: news.reason,
        }),
      ),
    },
  });
}
