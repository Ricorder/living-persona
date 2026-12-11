import type { PersonaCard, PersonaParams } from '@lp/contracts';
import { openDatabase } from '@/shared/db/sqlite';

export interface ParamsState extends PersonaParams {
  topicWeights: Record<string, number>;
}

// Пределы адаптации. Обратная связь меняет стиль общения, но не может
// ни обнулить инициативу, ни разогнать её до болтовни: личность остаётся.
export const LIMITS: Record<keyof PersonaParams, readonly [number, number]> = {
  initiative: [0.15, 0.95],
  verbosity: [0.1, 0.9],
  warmth: [0.25, 0.95],
};

export const TOPIC_LIMITS = [0, 1] as const;

export type Signal =
  | 'shorter'
  | 'longer'
  | 'more-initiative'
  | 'less-initiative'
  | 'warmer'
  | 'cooler'
  | 'reset';

interface SignalEffect {
  field: keyof PersonaParams;
  delta: number;
  note: string;
}

const EFFECTS: Record<Exclude<Signal, 'reset'>, SignalEffect> = {
  shorter: { field: 'verbosity', delta: -0.18, note: 'просил короче' },
  longer: { field: 'verbosity', delta: 0.18, note: 'просил подробнее' },
  'more-initiative': { field: 'initiative', delta: 0.18, note: 'просил чаще начинать самому' },
  'less-initiative': { field: 'initiative', delta: -0.18, note: 'просил реже начинать самому' },
  warmer: { field: 'warmth', delta: 0.15, note: 'просил теплее' },
  cooler: { field: 'warmth', delta: -0.15, note: 'просил сдержаннее' },
};

// Разговорные формулировки, по которым сигнал виден без кнопок.
const PHRASES: ReadonlyArray<readonly [RegExp, Exclude<Signal, 'reset'>]> = [
  [/(?:говори|говорить|говорите|пиши)\s+короче|покороче|кратче|не так длинно|сократи/i, 'shorter'],
  [/подробне[еей]|разверни|разверните|длиннее|расскажи больше/i, 'longer'],
  [/сам начинай|чаще спрашивай|сам предлагай темы|реже молчи/i, 'more-initiative'],
  [/не лезь с темами|реже начинай|не переспрашивай|хватит спрашивать/i, 'less-initiative'],
  [/потеплее|помягче|будь добрее|теплее/i, 'warmer'],
  [/сдержаннее|суше|без сюсюканья|холоднее/i, 'cooler'],
];

export function detectSignals(text: string): Exclude<Signal, 'reset'>[] {
  const found = new Set<Exclude<Signal, 'reset'>>();
  for (const [pattern, signal] of PHRASES) {
    if (pattern.test(text)) found.add(signal);
  }
  return [...found];
}

function clampTo(field: keyof PersonaParams, value: number): number {
  const [min, max] = LIMITS[field];
  return Math.min(max, Math.max(min, value));
}

function defaults(persona: PersonaCard): ParamsState {
  const weights: Record<string, number> = {};
  for (const topic of persona.topics) weights[topic.name] = topic.weight;
  return { ...persona.baseParams, topicWeights: weights };
}

export function getParams(persona: PersonaCard): ParamsState {
  const db = openDatabase();
  if (!db) return defaults(persona);

  const row = db
    .prepare(
      'select initiative, verbosity, warmth, topic_weights from persona_params where persona_slug = ?',
    )
    .get(persona.slug) as
    | { initiative: number; verbosity: number; warmth: number; topic_weights: string }
    | undefined;

  if (!row) {
    const fresh = defaults(persona);
    db.prepare(
      'insert or ignore into persona_params (persona_slug, initiative, verbosity, warmth, topic_weights) values (?, ?, ?, ?, ?)',
    ).run(
      persona.slug,
      fresh.initiative,
      fresh.verbosity,
      fresh.warmth,
      JSON.stringify(fresh.topicWeights),
    );
    return fresh;
  }

  let topicWeights: Record<string, number> = {};
  try {
    topicWeights = JSON.parse(row.topic_weights) as Record<string, number>;
  } catch {
    topicWeights = defaults(persona).topicWeights;
  }

  return {
    initiative: Number(row.initiative),
    verbosity: Number(row.verbosity),
    warmth: Number(row.warmth),
    topicWeights,
  };
}

export interface Change {
  field: string;
  before: number;
  after: number;
  signal: string;
}

function log(persona: PersonaCard, change: Change, detail: string): void {
  const db = openDatabase();
  if (!db) return;
  db.prepare(
    'insert into adaptation_log (persona_slug, signal, field, before_value, after_value, detail) values (?, ?, ?, ?, ?, ?)',
  ).run(persona.slug, change.signal, change.field, change.before, change.after, detail);
}

export function applySignal(
  persona: PersonaCard,
  signal: Exclude<Signal, 'reset'>,
  detail = '',
): Change[] {
  const db = openDatabase();
  if (!db) return [];

  const effect = EFFECTS[signal];
  if (!effect) return [];

  const state = getParams(persona);
  const before = state[effect.field];
  const after = clampTo(effect.field, before + effect.delta);
  if (Math.abs(after - before) < 0.001) return [];

  db.prepare(
    'update persona_params set initiative = ?, verbosity = ?, warmth = ?, updated_at = ? where persona_slug = ?',
  ).run(state.initiative, state.verbosity, state.warmth, new Date().toISOString(), persona.slug);

  // Имя колонки берётся из замкнутого перечисления полей, а не из ввода пользователя,
  // поэтому подстановка в SQL безопасна; отдельный массив-белый список это фиксирует.
  const COLUMN: Record<keyof PersonaParams, 'initiative' | 'verbosity' | 'warmth'> = {
    initiative: 'initiative',
    verbosity: 'verbosity',
    warmth: 'warmth',
  };
  db.prepare(
    `update persona_params set ${COLUMN[effect.field]} = ?, updated_at = ? where persona_slug = ?`,
  ).run(after, new Date().toISOString(), persona.slug);

  const change: Change = { field: effect.field, before, after, signal };
  log(persona, change, detail || effect.note);
  return [change];
}

/** Скрытая адаптация: тема мелькнула в разговоре — её вес растёт, но упирается в потолок. */
export function touchTopic(persona: PersonaCard, topicName: string, delta = 0.06): Change | null {
  const db = openDatabase();
  if (!db) return null;

  const state = getParams(persona);
  const known = Object.keys(state.topicWeights).find(
    (name) => name.toLowerCase() === topicName.toLowerCase(),
  );
  if (!known) return null;

  const before = state.topicWeights[known] ?? 0;
  const after = Math.min(TOPIC_LIMITS[1], Math.max(TOPIC_LIMITS[0], before + delta));
  if (Math.abs(after - before) < 0.001) return null;

  state.topicWeights[known] = after;
  db.prepare(
    'update persona_params set topic_weights = ?, updated_at = ? where persona_slug = ?',
  ).run(JSON.stringify(state.topicWeights), new Date().toISOString(), persona.slug);

  const change: Change = { field: `topic:${known}`, before, after, signal: 'mention' };
  log(persona, change, 'тема прозвучала в разговоре');
  return change;
}

export function topicsRanked(persona: PersonaCard): Array<[string, number]> {
  const state = getParams(persona);
  return Object.entries(state.topicWeights).sort((a, b) => b[1] - a[1]);
}

export function resetParams(persona: PersonaCard): ParamsState {
  const db = openDatabase();
  const fresh = defaults(persona);
  if (!db) return fresh;

  const before = getParams(persona);
  db.prepare(
    'insert or ignore into persona_params (persona_slug, initiative, verbosity, warmth, topic_weights) values (?, ?, ?, ?, ?)',
  ).run(
    persona.slug,
    fresh.initiative,
    fresh.verbosity,
    fresh.warmth,
    JSON.stringify(fresh.topicWeights),
  );
  db.prepare(
    'update persona_params set initiative = ?, verbosity = ?, warmth = ?, topic_weights = ?, updated_at = ? where persona_slug = ?',
  ).run(
    fresh.initiative,
    fresh.verbosity,
    fresh.warmth,
    JSON.stringify(fresh.topicWeights),
    new Date().toISOString(),
    persona.slug,
  );

  for (const field of ['initiative', 'verbosity', 'warmth'] as const) {
    log(
      persona,
      { field, before: before[field], after: fresh[field], signal: 'reset' },
      'сброс владельцем',
    );
  }

  return fresh;
}

export interface LogRow {
  id: number;
  signal: string;
  field: string;
  before_value: number;
  after_value: number;
  detail: string;
  created_at: string;
}

export function adaptationLog(persona: PersonaCard, limit = 10): LogRow[] {
  const db = openDatabase();
  if (!db) return [];
  return db
    .prepare(
      'select id, signal, field, before_value, after_value, detail, created_at from adaptation_log where persona_slug = ? order by id desc limit ?',
    )
    .all(persona.slug, limit) as unknown as LogRow[];
}
