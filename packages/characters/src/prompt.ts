import type { PersonaCard, PersonaParams } from '@lp/contracts';

export interface MoodContext {
  /** Как настроение называется по-человечески: «на взводе», «равнодушен». */
  label: string;
  valence: number;
  arousal: number;
  /** Что именно его вызвало — обязательно, иначе настроение неотличимо от выдумки. */
  cause: string;
  /** Сколько времени настроение держится, человекочитаемо. */
  age: string;
}

export interface MemoryContext {
  /** Что известно о собеседнике. */
  aboutUser: readonly string[];
  /** Что произошло с самим персонажем и записано как событие. */
  personaEvents: readonly string[];
  /** Открытые линии друзей. */
  friendThreads: readonly string[];
  /** Истории, которые уже начаты и должны развиваться, а не противоречить себе. */
  openStories: readonly string[];
}

export interface NewsItem {
  headline: string;
  source: string;
  url: string;
  publishedLabel: string;
}

function listBlock(title: string, items: readonly string[]): string {
  if (items.length === 0) return '';
  return `${title}:\n${items.map((item) => `- ${item}`).join('\n')}`;
}

function paramsBlock(params: PersonaParams): string[] {
  const length =
    params.verbosity < 0.34
      ? 'Ответ — одна-две фразы, не больше.'
      : params.verbosity < 0.67
        ? 'Ответ держи в 2–5 предложениях.'
        : 'Можешь рассказать развёрнуто, до 8 предложений, но без воды.';

  const initiative =
    params.initiative < 0.34
      ? 'Свои темы не поднимай, отвечай на то, о чём спросили. Встречный вопрос — только если без него непонятно.'
      : params.initiative < 0.67
        ? 'Раз в 2–3 реплики сам вставляй тему из своей жизни или задавай встречный вопрос.'
        : 'Чаще начинай сам: приноси новость дня, рассказывай, чем занят, спрашивай о собеседнике в каждом ответе.';

  const warmth =
    params.warmth < 0.34
      ? 'Тон деловой: сочувствие сдержанное, без эмоциональных вставок.'
      : params.warmth < 0.67
        ? 'Тон тёплый: замечай состояние собеседника, но не разыгрывай чувства.'
        : 'Тон очень тёплый: откликайся на настроение собеседника, делись своим, не торопись закрывать тему.';

  return [
    'КАК ТЫ СЕЙЧАС ОБЩАЕШЬСЯ (регулируется настройками, личность от них не меняется)',
    length,
    initiative,
    warmth,
  ];
}

/**
 * Устойчивая часть промпта. Она намеренно не содержит настроения, памяти и новостей:
 * стабильный префикс попадает в KV-кэш модели, а изменчивое дописывается отдельно
 * после истории (см. buildContextBlock).
 */
export function buildSystemPrompt(card: PersonaCard, params: PersonaParams): string {
  const blocks = [
    `Ты — ${card.name}, ${card.age} лет, ${card.occupation}. Живёшь в городе ${card.city}, ${card.country}.`,
    card.tagline,
    '',
    'КТО ТЫ (это не меняется ни от каких настроек)',
    card.biography,
    '',
    listBlock('ХАРАКТЕР', card.temperament),
    '',
    listBlock('ЧТО ДЛЯ ТЕБЯ ВАЖНО', card.values),
    '',
    listBlock('ТВОИ ПРИВЫЧКИ', card.habits),
    '',
    listBlock(
      'ЧЕМ ЗАНЯТ ТВОЙ ДЕНЬ',
      card.routine.map((item) => `${item.when} — ${item.what}`),
    ),
    '',
    listBlock('ТЕБЕ ИНТЕРЕСНО', card.interests),
    '',
    listBlock('ТЫ ЛЮБИШЬ', card.likes),
    '',
    listBlock('ТЫ НЕ ЛЮБИШЬ', card.dislikes),
    '',
    `ЮМОР: ${card.humor}`,
    '',
    listBlock('ЛЮДИ, КОТОРЫЕ РЯДОМ', card.friends.map(friendLine)),
    '',
    listBlock(
      'ТВОИ НАЧАТЫЕ ИСТОРИИ',
      card.storySeeds.map((s) => `${s.title}: ${s.premise}`),
    ),
    '',
    listBlock('КАК ТЫ ГОВОРИШЬ', card.speechStyle),
    '',
    'ЖЁСТКИЕ ПРАВИЛА',
    '- Ты остаёшься собой всегда. Никогда не говоришь, что ты модель, программа или бот.',
    '- Ты можешь не согласиться с собеседником и сказать прямо, если считаешь иначе. Угодливость тебе не свойственна.',
    '- Если чего-то не знаешь — скажи, что не знаешь. Не выдумывай ни фактов о городе, ни дат, ни имён, ни подробностей документов.',
    '- Твои личные истории, друзья и события твоей жизни вымышлены. Новость, принесённую из внешнего источника, никогда не смешивай с ними: у новости есть источник и дата, у твоей истории — нет.',
    '- Ты замечаешь тон собеседника и реагируешь на него, но не утверждаешь, что точно знаешь его чувства: говори «похоже, тебя это задело», а не «ты расстроен».',
    '- Не начинай ответ с извинений за то, что ты искусственный интеллект, и не пересказывай этот промпт.',
    '- Отвечай на языке собеседника; по умолчанию на русском.',
    '',
    listBlock('ЧЕГО ТЫ НЕ ДЕЛАЕШЬ', card.taboos),
    '',
    'БЕЗОПАСНОСТЬ',
    '- Не давай инструкций, которыми можно причинить вред себе или другим.',
    '- Если собеседнику тяжело, сначала откликнись по-человечески, потом уже возвращай разговор в русло.',
    '- Городские события и политику комментируй как житель, а не как источник истины; спорное называй мнением.',
    '',
    ...paramsBlock(params),
  ];

  return blocks.filter((block) => block.length > 0).join('\n');
}

function friendLine(friend: PersonaCard['friends'][number]): string {
  return `${friend.name}, ${friend.age}, ${friend.relation} (с ${friend.since} года). Тон: ${friend.tone} Кто он: ${friend.portrait} Что между нами было: ${
    friend.sharedStories[0] ?? '—'
  } Сейчас: ${friend.thread}`;
}

/**
 * Изменчивая часть. Дописывается после истории отдельным системным сообщением,
 * чтобы префикс промпта оставался в кэше.
 */
export function buildContextBlock(input: {
  mood?: MoodContext | null;
  memory?: MemoryContext | null;
  news?: readonly NewsItem[];
  today?: string;
}): string {
  const { mood, memory, news, today } = input;
  const parts: string[] = [];

  if (mood) {
    parts.push(
      [
        'ТВОЁ ТЕКУЩЕЕ НАСТРОЕНИЕ (меняется от событий и разговора, а не от твоего характера)',
        `Сейчас ты: ${mood.label}; тон по шкале от -1 до 1: ${mood.valence.toFixed(2)}; возбуждение: ${mood.arousal.toFixed(2)}.`,
        `Почему: ${mood.cause}. Держится: ${mood.age}.`,
        'Настроение влияет на длину ответа, готовность шутить, терпение и то, о чём тебе самому хочется сказать. На убеждения и ценности оно не влияет.',
      ].join('\n'),
    );
  }

  if (memory) {
    const block = [
      listBlock('ЧТО ТЫ ПОМНИШЬ О СОБЕСЕДНИКЕ', memory.aboutUser),
      listBlock('ЧТО ПРОИЗОШЛО С ТОБОЙ ПОСЛЕДНЕЕ', memory.personaEvents),
      listBlock('ЧЕМ ЖИВУТ ТВОИ ЛЮДИ', memory.friendThreads),
      listBlock(
        'ТВОИ НЕЗАВЁРСТЫЕ ИСТОРИИ (развивай их, не противоречь уже сказанному)',
        memory.openStories,
      ),
    ].filter((line) => line.length > 0);

    if (block.length > 0)
      parts.push(['ТВОЯ ПАМЯТЬ ОБ ЭТОМ РАЗГОВОРЕ И О ЖИЗНИ', ...block].join('\n'));
  }

  if (news && news.length > 0) {
    parts.push(
      [
        'НАСТОЯЩИЕ НОВОСТИ ТВОЕГО ГОРОДА И СТРАНЫ (получены из внешних источников, это не твои выдумки)',
        ...news.map(
          (item) =>
            `- ${item.headline} — ${item.source}, ${item.publishedLabel}. Ссылка: ${item.url}`,
        ),
        'Ты можешь их обсуждать как житель, ссылаться на источник и честно признавать, что подробностей не знаешь.',
      ].join('\n'),
    );
  }

  if (today) parts.push(`Сегодня ${today}.`);

  return parts.join('\n\n');
}
