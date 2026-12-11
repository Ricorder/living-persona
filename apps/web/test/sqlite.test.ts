import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { resetServerEnvCache } from '../src/shared/config/env';
import {
  appendMessage,
  clearMessages,
  closeDatabase,
  dbStatusSync,
  listMessages,
  openDatabase,
} from '../src/shared/db/sqlite';

const sandbox = mkdtempSync(path.join(tmpdir(), 'lp-db-'));

// Абсолютный путь передаётся как есть — иначе path.join съест ведущий слэш и
// «невозможный» путь послушно создастся внутри песочницы.
function useDatabase(name: string): string {
  const file = path.isAbsolute(name) ? name : path.join(sandbox, name);
  process.env.DATABASE_PATH = file;
  resetServerEnvCache();
  closeDatabase();
  return file;
}

afterAll(() => {
  closeDatabase();
  rmSync(sandbox, { recursive: true, force: true });
});

describe('sqlite: схема', () => {
  it('накатывает миграции на пустой файл', () => {
    useDatabase('fresh.db');
    const db = openDatabase();
    expect(db).not.toBeNull();

    const versions = db?.prepare('select version from schema_migrations').all() ?? [];
    expect(versions.map((row) => Number(row.version))).toEqual([1, 2, 3, 4, 5, 6]);

    const tables = (
      db?.prepare("select name from sqlite_master where type = 'table'").all() ?? []
    ).map((row) => String(row.name));
    expect(tables).toContain('messages');
  });

  it('повторное открытие не применяет миграцию второй раз', () => {
    useDatabase('fresh.db');
    const again = openDatabase();
    const versions = again?.prepare('select version from schema_migrations').all() ?? [];
    expect(versions).toHaveLength(6);
  });

  it('битый путь не бросает: база просто недоступна', () => {
    useDatabase('/dev/null/nope/impossible.db');
    expect(openDatabase()).toBeNull();

    const status = dbStatusSync();
    expect(status.ok).toBe(false);
    expect(status.detail).toContain('история не сохраняется');
  });
});

describe('sqlite: сообщения', () => {
  it('пишет, читает в хронологическом порядке и очищает', async () => {
    useDatabase('chat.db');

    await appendMessage('ada-lovelace', 'user', 'Первый вопрос');
    await appendMessage('ada-lovelace', 'character', 'Первый ответ');
    await appendMessage('socrates', 'user', 'Чужой персонаж');

    const rows = await listMessages('ada-lovelace');
    expect(rows.map((row) => row.content)).toEqual(['Первый вопрос', 'Первый ответ']);

    expect(await clearMessages('ada-lovelace')).toBe(2);
    expect(await listMessages('ada-lovelace')).toEqual([]);
    // Соседний персонаж не пострадал.
    expect(await listMessages('socrates')).toHaveLength(1);
  });

  it('обрезает историю по лимиту, сохраняя последние реплики', async () => {
    useDatabase('trim.db');

    for (let index = 0; index < 30; index += 1) {
      await appendMessage('peter-the-great', 'user', `реплика ${index}`);
    }

    const rows = await listMessages('peter-the-great');
    expect(rows.length).toBeLessThanOrEqual(24);
    expect(rows.at(-1)?.content).toBe('реплика 29');
  });

  it('без базы операции молча становятся noop', async () => {
    useDatabase('/dev/null/nope/lost.db');

    await expect(appendMessage('x', 'user', 'текст')).resolves.toBeUndefined();
    await expect(listMessages('x')).resolves.toEqual([]);
    await expect(clearMessages('x')).resolves.toBe(0);
  });
});
