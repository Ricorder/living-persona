import { describe, expect, it } from 'vitest';
import { CharacterCardSchema } from '../src/character';
import { ChatRequestSchema, ChatStreamEventSchema } from '../src/chat';

const MINIMAL = {
  slug: 'test-person',
  kind: 'historical',
  name: 'Тест',
  title: 'Проверочный персонаж',
  yearsLabel: '1700–1750',
  born: 1700,
  died: 1750,
  knowledgeCutoff: 1750,
  language: 'ru',
  tagline: 'строка',
  greeting: 'приветствие',
  persona: 'описание характера',
  speechStyle: ['коротко'],
  facts: ['факт'],
  quotes: ['цитата'],
  taboos: ['запрет'],
  voice: { ttsVoice: 'Milena', rate: 160, pitch: 100, timbreHint: 'ровный' },
  appearance: {
    faceShape: 'oval',
    ageLook: 'middle',
    skinTone: '#fff',
    skinShade: '#eee',
    blush: '#ddd',
    eyeColor: '#333',
    hairColor: '#222',
    hairStyle: 'short',
    facialHair: 'none',
    garment: 'toga',
    garmentColor: '#ccc',
    garmentTrim: '#bbb',
    accessory: 'none',
    accessoryColor: '#aaa',
    browThickness: 1,
    backdropInner: '#111',
    backdropOuter: '#000',
  },
  rights: { status: 'public-domain', note: 'проверка' },
};

describe('CharacterCardSchema', () => {
  it('принимает корректную карточку', () => {
    expect(CharacterCardSchema.safeParse(MINIMAL).success).toBe(true);
  });

  it('отклоняет slug с заглавными буквами', () => {
    expect(CharacterCardSchema.safeParse({ ...MINIMAL, slug: 'Test Person' }).success).toBe(false);
  });

  it('отклоняет неизвестный стиль причёски', () => {
    const broken = {
      ...MINIMAL,
      appearance: { ...MINIMAL.appearance, hairStyle: 'mohawk' },
    };
    expect(CharacterCardSchema.safeParse(broken).success).toBe(false);
  });

  it('отклоняет тембр голоса вне диапазона', () => {
    const broken = { ...MINIMAL, voice: { ...MINIMAL.voice, pitch: 10 } };
    expect(CharacterCardSchema.safeParse(broken).success).toBe(false);
  });
});

describe('ChatRequestSchema', () => {
  it('принимает запрос с историей', () => {
    const parsed = ChatRequestSchema.safeParse({
      characterSlug: 'test-person',
      messages: [{ role: 'user', content: 'вопрос' }],
    });
    expect(parsed.success).toBe(true);
  });

  it('отклоняет неизвестную роль', () => {
    const parsed = ChatRequestSchema.safeParse({
      characterSlug: 'test-person',
      messages: [{ role: 'narrator', content: 'вопрос' }],
    });
    expect(parsed.success).toBe(false);
  });
});

describe('ChatStreamEventSchema', () => {
  it('различает типы событий по полю type', () => {
    expect(ChatStreamEventSchema.safeParse({ type: 'delta', text: 'слово' }).success).toBe(true);
    expect(
      ChatStreamEventSchema.safeParse({
        type: 'done',
        content: 'ответ',
        tokens: 12,
        durationMs: 300,
      }).success,
    ).toBe(true);
    expect(ChatStreamEventSchema.safeParse({ type: 'delta' }).success).toBe(false);
  });
});
