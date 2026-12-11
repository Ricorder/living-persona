import type { PersonaCard, StorySeed } from '@lp/contracts';
import { openDatabase } from '@/shared/db/sqlite';
import { appendMessage } from './conversation';
import { recordMoodEvent } from './mood';

export type ArcStage = 'seed' | 'open' | 'developing' | 'resolved';

export interface ArcRow {
  id: number;
  slug: string;
  title: string;
  stage: ArcStage;
  detail: string;
  turns_since_progress: number;
  progressed_at: string;
}

const NEXT_STAGE: Record<ArcStage, ArcStage> = {
  seed: 'open',
  open: 'developing',
  developing: 'resolved',
  resolved: 'resolved',
};

// Сколько реплик должно пройти, чтобы история двинулась дальше. Завязка не может
// обновляться в каждом ответе: развитие должно быть видно между разговорами.
export const TURNS_BETWEEN_PROGRESS = 3;

/**
 * Пары противоположных утверждений. Если одна стадия говорит одно, а следующая
 * прямо противоположное — это противоречие, и оно допустимо только с объяснением
 * в том же тексте (см. EXPLANATION_MARKERS).
 */
const ANTONYM_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['уехал', 'остался'],
  ['уходит', 'остается'],
  ['продал', 'оставил'],
  ['отказался', 'согласился'],
  ['закрыли', 'открыли'],
  ['заболел', 'выздоровел'],
  ['поссорились', 'помирились'],
  ['разорвал', 'возобновил'],
];

const EXPLANATION_MARKERS = ['потому что', 'решил', 'передумал', 'оказалось', 'хотя', 'но потом'];

export function findConflict(previous: readonly string[], next: string): string | null {
  const lowerNext = next.toLowerCase();
  const lowerPrevious = previous.map((text) => text.toLowerCase());

  for (const [a, b] of ANTONYM_PAIRS) {
    for (const old of lowerPrevious) {
      const conflict =
        (old.includes(a) && lowerNext.includes(b)) || (old.includes(b) && lowerNext.includes(a));
      if (conflict) return `${a} / ${b}`;
    }
  }

  return null;
}

export function hasExplanation(text: string): boolean {
  const lower = text.toLowerCase();
  return EXPLANATION_MARKERS.some((marker) => lower.includes(marker));
}

export function ensureArcs(persona: PersonaCard): number {
  const db = openDatabase();
  if (!db) return 0;

  let created = 0;
  for (const seed of persona.storySeeds) {
    const result = db
      .prepare(
        'insert or ignore into story_arcs (persona_slug, slug, title, stage, detail) values (?, ?, ?, ?, ?)',
      )
      .run(persona.slug, seed.slug, seed.title, 'seed', seed.premise);
    created += Number(result.changes);
  }

  return created;
}

export function listArcs(persona: PersonaCard): ArcRow[] {
  const db = openDatabase();
  if (!db) return [];
  return db
    .prepare(
      'select id, slug, title, stage, detail, turns_since_progress, progressed_at from story_arcs where persona_slug = ? order by id',
    )
    .all(persona.slug) as unknown as ArcRow[];
}

export function bumpArcTurns(persona: PersonaCard): void {
  const db = openDatabase();
  if (!db) return;
  db.prepare(
    'update story_arcs set turns_since_progress = turns_since_progress + 1 where persona_slug = ? and stage != ?',
  ).run(persona.slug, 'resolved');
}

export interface ProgressResult {
  arc: ArcRow;
  stageLabel: string;
  detail: string;
  applied: boolean;
  /** Причина, по которой прогресс не применён: противоречие без объяснения. */
  blockedBy: string | null;
}

/**
 * Двигает одну назревшую историю. Берёт следующую стадию из карточки, а не из
 * генератора: так развитие историй остаётся связным и проверяемым, а текст модели
 * только пересказывает уже записанное событие.
 */
export function progressDueArc(
  persona: PersonaCard,
  sessionId: number | null,
): ProgressResult | null {
  const db = openDatabase();
  if (!db) return null;

  ensureArcs(persona);

  const arcs = listArcs(persona).filter(
    (arc) => arc.stage !== 'resolved' && arc.turns_since_progress >= TURNS_BETWEEN_PROGRESS,
  );
  if (arcs.length === 0) return null;

  const arc = arcs[0];
  if (!arc) return null;
  const seed = persona.storySeeds.find((item) => item.slug === arc.slug);
  if (!seed) return null;

  const stageIndex = stageToIndex(arc.stage);
  const nextStage = NEXT_STAGE[arc.stage];
  const stage = seed.stages[Math.min(stageIndex, seed.stages.length - 1)];
  if (!stage) return null;

  const priorDetails = [arc.detail];
  const conflict = findConflict(priorDetails, stage.detail);
  if (conflict && !hasExplanation(stage.detail)) {
    // Противоречие без объяснения не записывается: вместо этого история остаётся
    // на прежней стадии, и в журнал попадает причина отказа.
    return {
      arc,
      stageLabel: stage.label,
      detail: stage.detail,
      applied: false,
      blockedBy: `противоречие (${conflict}) без объяснения`,
    };
  }

  const now = new Date().toISOString();
  db.prepare(
    'update story_arcs set stage = ?, detail = ?, turns_since_progress = 0, progressed_at = ? where id = ?',
  ).run(nextStage, stage.detail, now, arc.id);

  recordMoodEvent(persona, {
    kind: 'story',
    title: `${arc.title}: ${stage.label}`,
    detail: stage.detail,
    dValence: stage.dValence,
    dArousal: stage.dArousal,
    source: 'life',
  });

  appendMessage({
    persona,
    sessionId,
    role: 'character',
    kind: 'story',
    content: stage.detail,
    meta: { arcSlug: arc.slug, title: arc.title, stage: nextStage, stageLabel: stage.label },
  });

  return {
    arc: {
      ...arc,
      stage: nextStage,
      detail: stage.detail,
      turns_since_progress: 0,
      progressed_at: now,
    },
    stageLabel: stage.label,
    detail: stage.detail,
    applied: true,
    blockedBy: null,
  };
}

function stageToIndex(stage: ArcStage): number {
  if (stage === 'seed') return 0;
  if (stage === 'open') return 1;
  return 2;
}

export function seedStageFor(seed: StorySeed, stage: ArcStage) {
  return seed.stages[Math.min(stageToIndex(stage), seed.stages.length - 1)];
}

/** Строки для промпта: незакрытые линии в том виде, в каком они записаны. */
export function openStoryLines(persona: PersonaCard): string[] {
  return listArcs(persona)
    .filter((arc) => arc.stage !== 'resolved')
    .map((arc) => `${arc.title} [${STAGE_LABEL[arc.stage]}]: ${arc.detail}`);
}

export const STAGE_LABEL: Record<ArcStage, string> = {
  seed: 'заготовлено',
  open: 'завязка',
  developing: 'развивается',
  resolved: 'завершено',
};
