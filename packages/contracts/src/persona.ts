import { z } from 'zod';

// Аффекты портрета. Это НЕ настроение: настроение — числовое состояние с причиной
// и сроком жизни (shared/mood), а сюда приходит только то, что умеет нарисовать
// процедурный портрет. Переход «настроение -> аффект» делает emotionFromMood().
export const EmotionSchema = z.enum(['neutral', 'joy', 'thought', 'surprise', 'stern', 'sorrow']);

export type Emotion = z.infer<typeof EmotionSchema>;

export const HairStyleSchema = z.enum(['bald', 'short', 'long', 'powdered-wig', 'laurel']);

export type HairStyle = z.infer<typeof HairStyleSchema>;

export const FacialHairSchema = z.enum([
  'none',
  'moustache',
  'short-beard',
  'long-beard',
  'full-beard',
]);

export type FacialHair = z.infer<typeof FacialHairSchema>;

export const GarmentSchema = z.enum([
  'imperial-robe',
  'military-coat',
  'renaissance-tunic',
  'toga',
  'modern-jacket',
]);

export type Garment = z.infer<typeof GarmentSchema>;

export const AccessorySchema = z.enum(['none', 'crown', 'sash', 'monocle', 'earring', 'necklace']);

export type Accessory = z.infer<typeof AccessorySchema>;

export const FaceShapeSchema = z.enum(['oval', 'round', 'long', 'square']);

export type FaceShape = z.infer<typeof FaceShapeSchema>;

export const AgeLookSchema = z.enum(['young', 'middle', 'old']);

export type AgeLook = z.infer<typeof AgeLookSchema>;

export const AvatarAppearanceSchema = z.object({
  faceShape: FaceShapeSchema,
  ageLook: AgeLookSchema,
  skinTone: z.string(),
  skinShade: z.string(),
  blush: z.string(),
  eyeColor: z.string(),
  hairColor: z.string(),
  hairStyle: HairStyleSchema,
  facialHair: FacialHairSchema,
  garment: GarmentSchema,
  garmentColor: z.string(),
  garmentTrim: z.string(),
  accessory: AccessorySchema,
  accessoryColor: z.string(),
  browThickness: z.number().min(0.4).max(2),
  backdropInner: z.string(),
  backdropOuter: z.string(),
});

export type AvatarAppearance = z.infer<typeof AvatarAppearanceSchema>;

export const VoiceSchema = z.object({
  ttsVoice: z.string(),
  rate: z.number().min(80).max(260),
  pitch: z.number().min(40).max(160),
  timbreHint: z.string(),
});

export type Voice = z.infer<typeof VoiceSchema>;

export const RightsSchema = z.object({
  status: z.enum(['public-domain', 'own-design', 'licensed']),
  note: z.string(),
});

export type Rights = z.infer<typeof RightsSchema>;

/** Устойчивое: человек оставался таким и год назад, и останется завтра. */
export const FriendSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string(),
  relation: z.string(),
  age: z.number().int().min(0).max(120),
  tone: z.string(),
  since: z.number().int(),
  portrait: z.string(),
  sharedStories: z.array(z.string()),
  // Открытая линия: то, что может развиваться между разговорами.
  thread: z.string(),
});

export type Friend = z.infer<typeof FriendSchema>;

export const LifeEventSchema = z.object({
  title: z.string(),
  detail: z.string(),
  dValence: z.number().min(-0.5).max(0.5),
  dArousal: z.number().min(-0.5).max(0.5),
});

export type LifeEvent = z.infer<typeof LifeEventSchema>;

export const NewsSourceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  url: z.url(),
  scope: z.enum(['city', 'country']),
});

export type NewsSource = z.infer<typeof NewsSourceSchema>;

export const NewsConfigSchema = z.object({
  sources: z.array(NewsSourceSchema).min(1),
  // По названиям мест отбираются городские сюжеты из общей выдачи.
  placeNames: z.array(z.string()).min(1),
  // Как часто ходить в сеть. Кэш старше этого срока обновляется при следующем запросе.
  refreshMinutes: z.number().int().min(5).max(1440),
});

export type NewsConfig = z.infer<typeof NewsConfigSchema>;

export const StoryStageSchema = z.object({
  label: z.string(),
  detail: z.string(),
  // Чем стадия двигает настроение: связь «событие -> настроение» задаётся данными,
  // а не догадывается по тексту.
  dValence: z.number().min(-0.5).max(0.5),
  dArousal: z.number().min(-0.5).max(0.5),
});

export type StoryStage = z.infer<typeof StoryStageSchema>;

export const StorySeedSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string(),
  premise: z.string(),
  cast: z.array(z.string()),
  openQuestion: z.string(),
  // Стадии идут по порядку: развитие истории не может взять и отменить себя.
  stages: z.array(StoryStageSchema).min(2).max(6),
});

export type StorySeed = z.infer<typeof StorySeedSchema>;

export const RoutineItemSchema = z.object({
  when: z.string(),
  what: z.string(),
});

export type RoutineItem = z.infer<typeof RoutineItemSchema>;

export const TopicWeightSchema = z.object({
  name: z.string(),
  weight: z.number().min(0).max(1),
});

export type TopicWeight = z.infer<typeof TopicWeightSchema>;

export const MoodBaselineSchema = z.object({
  valence: z.number().min(-1).max(1),
  arousal: z.number().min(0).max(1),
  dominant: EmotionSchema,
});

export type MoodBaseline = z.infer<typeof MoodBaselineSchema>;

export const PersonaParamsSchema = z.object({
  // Насколько часто персонаж сам начинает тему и задаёт вопросы.
  initiative: z.number().min(0).max(1),
  // Длина реплики: 0 — одна фраза, 1 — развёрнутый рассказ.
  verbosity: z.number().min(0).max(1),
  // Теплота тона: сочувствие, обращение, эмоциональные вставки.
  warmth: z.number().min(0).max(1),
});

export type PersonaParams = z.infer<typeof PersonaParamsSchema>;

const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const PersonaCardSchema = z
  .object({
    slug: Slug,
    name: z.string(),
    shortName: z.string(),
    age: z.number().int().min(16).max(110),
    occupation: z.string(),
    city: z.string(),
    country: z.string(),
    timezone: z.string(),
    tagline: z.string(),
    greeting: z.string(),

    // --- слой 1: устойчивые черты ---
    biography: z.string(),
    temperament: z.array(z.string()),
    values: z.array(z.string()),
    habits: z.array(z.string()),
    routine: z.array(RoutineItemSchema),
    interests: z.array(z.string()),
    likes: z.array(z.string()),
    dislikes: z.array(z.string()),
    speechStyle: z.array(z.string()),
    humor: z.string(),
    taboos: z.array(z.string()),
    friends: z.array(FriendSchema),
    storySeeds: z.array(StorySeedSchema),
    // Чем персонаж жил, пока его не спрашивали.
    lifeEvents: z.array(LifeEventSchema).min(4),
    // Внешние источники новостей его города и страны.
    news: NewsConfigSchema,

    // --- слой 2: отправная точка настроения и параметров ---
    moodBaseline: MoodBaselineSchema,
    baseParams: PersonaParamsSchema,
    topics: z.array(TopicWeightSchema),

    appearance: AvatarAppearanceSchema,
    voice: VoiceSchema,
    rights: RightsSchema,

    // Пометка для интерфейса и README: личные лица вымышлены.
    disclaimer: z.string(),
  })
  .strict();

export type PersonaCard = z.infer<typeof PersonaCardSchema>;

export const PersonaSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  occupation: z.string(),
  city: z.string(),
  country: z.string(),
  tagline: z.string(),
  appearance: AvatarAppearanceSchema,
});

export type PersonaSummary = z.infer<typeof PersonaSummarySchema>;
