const TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

export function slugify(value: string): string {
  const translit = [...value.toLowerCase()].map((char) => TRANSLIT[char] ?? char).join('');

  return translit
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export const DEFAULT_APPEARANCE = {
  faceShape: 'oval',
  ageLook: 'middle',
  skinTone: '#e8c8a8',
  skinShade: '#c99a72',
  blush: '#c98a76',
  eyeColor: '#4a4034',
  hairColor: '#5a4632',
  hairStyle: 'short',
  facialHair: 'none',
  garment: 'renaissance-tunic',
  garmentColor: '#4a3b5a',
  garmentTrim: '#c9a76a',
  accessory: 'none',
  accessoryColor: '#c9a76a',
  browThickness: 1,
  backdropInner: '#2a3444',
  backdropOuter: '#10141c',
} as const;

export const DEFAULT_VOICE = {
  ttsVoice: 'Milena',
  rate: 170,
  pitch: 100,
  timbreHint: 'ровный голос; мужской тембр наберите тоном 66–80',
} as const;

// Черновик от модели приходит без оформления, голоса и прав: дополняем его так,
// чтобы результат сразу проходил схему, а человек правил только содержательное.
export function withDraftDefaults(draft: Record<string, unknown>): Record<string, unknown> {
  const name =
    typeof draft.name === 'string' && draft.name.trim() ? draft.name.trim() : 'новый персонаж';
  const slug = slugify(typeof draft.slug === 'string' ? draft.slug : name) || 'new-person';

  return {
    kind: 'historical',
    language: 'ru',
    voice: { ...DEFAULT_VOICE },
    appearance: { ...DEFAULT_APPEARANCE },
    rights: {
      status: 'public-domain',
      note: 'Карточка собрана из присланного текста; проверьте, что образ и факты свободны от чужих прав.',
    },
    ...draft,
    name,
    slug,
  };
}

export const EMPTY_CARD_TEMPLATE: Record<string, unknown> = {
  slug: 'new-person',
  kind: 'historical',
  name: 'Имя персонажа',
  title: 'Кем он был',
  yearsLabel: '1700–1750',
  born: 1700,
  died: 1750,
  knowledgeCutoff: 1750,
  language: 'ru',
  tagline: 'Одна цепляющая фраза',
  greeting: 'Здравствуй. Скажи, о чём хочешь спросить.',
  persona: 'Описание характера и биографической основы, обращение на «ты», 3–5 предложений.',
  speechStyle: ['Короткие фразы.', 'Отвечай в 3–6 предложений.'],
  facts: ['Проверяемый факт из биографии, одной строкой.'],
  quotes: ['Образец речи от первого лица.'],
  taboos: ['Не знаешь ничего после года knowledgeCutoff.', 'Не признаёшься, что ты программа.'],
  voice: { ...DEFAULT_VOICE },
  appearance: { ...DEFAULT_APPEARANCE },
  rights: {
    status: 'public-domain',
    note: 'Проверьте права на образ и факты.',
  },
};
