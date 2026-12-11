import { getPersona } from '@lp/characters';
import { getServerEnv } from '@/shared/config/env';
import { getNews } from '@/shared/news';
import { latestSession } from '@/shared/state/conversation';
import { hoursAway } from '@/shared/state/life';
import { countFacts } from '@/shared/state/memory';
import { emotionFor, readMood, recentMoodEvents } from '@/shared/state/mood';
import { adaptationLog, getParams } from '@/shared/state/params';
import { listArcs } from '@/shared/state/stories';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await context.params;
  if (!SLUG_PATTERN.test(slug))
    return Response.json({ error: `Недопустимый slug: ${slug}` }, { status: 400 });

  const persona = await getPersona(slug);
  if (!persona) return Response.json({ error: 'Персонаж не найден' }, { status: 404 });

  const env = getServerEnv();
  const mood = readMood(persona);
  const news = await getNews(persona, env, 4);

  return Response.json(
    {
      persona: {
        slug: persona.slug,
        name: persona.name,
        city: persona.city,
        country: persona.country,
        occupation: persona.occupation,
        disclaimer: persona.disclaimer,
      },
      mood: mood
        ? {
            label: mood.label,
            valence: Math.round(mood.valence * 100) / 100,
            arousal: Math.round(mood.arousal * 100) / 100,
            cause: mood.cause,
            emotion: emotionFor(mood.valence, mood.arousal),
          }
        : null,
      moodEvents: recentMoodEvents(persona, 8).map((event) => ({
        title: event.title,
        detail: event.detail,
        kind: event.kind,
        source: event.source,
        delta: Math.round(event.delta_valence * 100) / 100,
        before: Math.round(event.before_valence * 100) / 100,
        after: Math.round(event.after_valence * 100) / 100,
        at: event.created_at,
      })),
      params: getParams(persona),
      adaptation: adaptationLog(persona, 8).map((row) => ({
        signal: row.signal,
        field: row.field,
        before: Math.round(row.before_value * 100) / 100,
        after: Math.round(row.after_value * 100) / 100,
        detail: row.detail,
        at: row.created_at,
      })),
      memory: { facts: countFacts(persona) },
      stories: listArcs(persona).map((arc) => ({
        slug: arc.slug,
        title: arc.title,
        stage: arc.stage,
        detail: arc.detail,
        turnsSinceProgress: arc.turns_since_progress,
      })),
      session: {
        id: latestSession(persona)?.id ?? null,
        hoursAway: hoursAway(persona),
      },
      news: {
        reason: news.reason,
        attempted: news.attempted,
        lastError: news.lastError,
        items: news.items,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
