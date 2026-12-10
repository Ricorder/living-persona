import { z } from 'zod';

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

export const CharacterVoiceSchema = z.object({
  ttsVoice: z.string(),
  rate: z.number().min(80).max(260),
  pitch: z.number().min(40).max(160),
  timbreHint: z.string(),
});

export type CharacterVoice = z.infer<typeof CharacterVoiceSchema>;

export const CharacterKindSchema = z.enum(['historical', 'archetype']);

export type CharacterKind = z.infer<typeof CharacterKindSchema>;

export const CharacterRightsSchema = z.object({
  status: z.enum(['public-domain', 'own-design', 'licensed']),
  note: z.string(),
});

export type CharacterRights = z.infer<typeof CharacterRightsSchema>;

export const CharacterCardSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  kind: CharacterKindSchema,
  name: z.string(),
  title: z.string(),
  yearsLabel: z.string(),
  born: z.number().int(),
  died: z.number().int().nullable(),
  knowledgeCutoff: z.number().int(),
  language: z.enum(['ru', 'en']),
  tagline: z.string(),
  greeting: z.string(),
  persona: z.string(),
  speechStyle: z.array(z.string()),
  facts: z.array(z.string()),
  quotes: z.array(z.string()),
  taboos: z.array(z.string()),
  voice: CharacterVoiceSchema,
  appearance: AvatarAppearanceSchema,
  rights: CharacterRightsSchema,
});

export type CharacterCard = z.infer<typeof CharacterCardSchema>;

export const CharacterSummarySchema = CharacterCardSchema.pick({
  slug: true,
  kind: true,
  name: true,
  title: true,
  yearsLabel: true,
  tagline: true,
  language: true,
  appearance: true,
});

export type CharacterSummary = z.infer<typeof CharacterSummarySchema>;
