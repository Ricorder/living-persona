import { describe, expect, it } from 'vitest';
import {
  type StoredMessageRow,
  toChatMessage,
  toChatMessages,
} from '../src/shared/db/message-mapping';

const ROW: StoredMessageRow = {
  id: 42,
  role: 'character',
  content: 'Здравствуй.',
  created_at: '2026-11-20T10:00:00.000Z',
};

describe('toChatMessage', () => {
  it('преобразует строку базы в сообщение чата', () => {
    const message = toChatMessage(ROW);
    expect(message).not.toBeNull();
    expect(message?.id).toBe('db-42');
    expect(message?.role).toBe('character');
    expect(message?.content).toBe('Здравствуй.');
    expect(message?.createdAt).toBe(Date.parse('2026-11-20T10:00:00.000Z'));
  });

  it('принимает created_at объектом Date', () => {
    const date = new Date('2026-11-20T10:00:00.000Z');
    expect(toChatMessage({ ...ROW, created_at: date })?.createdAt).toBe(date.getTime());
  });

  it('отбрасывает неизвестную роль', () => {
    expect(toChatMessage({ ...ROW, role: 'narrator' })).toBeNull();
  });

  it('отбрасывает пустое содержимое', () => {
    expect(toChatMessage({ ...ROW, content: '' })).toBeNull();
  });

  it('отбрасывает нечитаемую дату', () => {
    expect(toChatMessage({ ...ROW, created_at: 'не дата' })).toBeNull();
  });
});

describe('toChatMessages', () => {
  it('пропускает битые строки и сохраняет порядок', () => {
    const rows: StoredMessageRow[] = [
      { ...ROW, id: 1, role: 'user', content: 'вопрос' },
      { ...ROW, id: 2, role: 'narrator', content: 'мусор' },
      { ...ROW, id: 3, role: 'character', content: 'ответ' },
    ];

    const messages = toChatMessages(rows);
    expect(messages).toHaveLength(2);
    expect(messages.map((message) => message.role)).toEqual(['user', 'character']);
  });

  it('пустой список даёт пустой результат', () => {
    expect(toChatMessages([])).toEqual([]);
  });
});

describe('тип сообщения и метаданные', () => {
  it('без kind считает реплику текстом', () => {
    expect(toChatMessage(ROW)?.kind).toBe('text');
    expect(toChatMessage(ROW)?.meta).toBeNull();
  });

  it('различает реплику, историю, новость и отметку', () => {
    for (const kind of ['text', 'story', 'news', 'note']) {
      expect(toChatMessage({ ...ROW, kind })?.kind).toBe(kind);
    }
    expect(toChatMessage({ ...ROW, kind: 'секретный' })?.kind).toBe('text');
  });

  it('разбирает meta и не падает на битом json', () => {
    const withMeta = toChatMessage({ ...ROW, meta: '{"arcSlug":"vahta-timura","stage":"open"}' });
    expect(withMeta?.meta).toEqual({ arcSlug: 'vahta-timura', stage: 'open' });
    expect(toChatMessage({ ...ROW, meta: '{не json' })?.meta).toBeNull();
  });
});
