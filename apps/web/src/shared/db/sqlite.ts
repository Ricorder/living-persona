import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MAX_HISTORY_MESSAGES } from '@lp/contracts';
import { getServerEnv } from '@/shared/config/env';
import type { StoredMessageRow } from './message-mapping';
import { MIGRATIONS } from './migrations';

const HOLDER_KEY = '__lpSqliteHolder';

interface Holder {
  db: DatabaseSync | null;
  file: string | null;
  failure: string | null;
}

// Модуль перечитывается при горячей перезагрузке dev-сервера, а открытое соединение
// держать надо одно: иначе WAL-файл переоткрывается на каждый запрос.
function holder(): Holder {
  const scope = globalThis as Record<string, unknown>;
  if (!scope[HOLDER_KEY]) scope[HOLDER_KEY] = { db: null, file: null, failure: null };
  return scope[HOLDER_KEY] as Holder;
}

export function applyMigrations(db: DatabaseSync): number {
  db.exec(
    `create table if not exists schema_migrations (
      version integer primary key,
      applied_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )`,
  );

  const applied = new Set(
    db
      .prepare('select version from schema_migrations')
      .all()
      .map((row) => Number(row.version)),
  );

  let appliedNow = 0;
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    db.exec('begin');
    try {
      db.exec(migration.sql);
      db.prepare('insert into schema_migrations (version) values (?)').run(migration.version);
      db.exec('commit');
      appliedNow += 1;
    } catch (error) {
      db.exec('rollback');
      throw error;
    }
  }

  return appliedNow;
}

export function resolveDatabasePath(raw: string): string {
  // Файл базы появляется в рантайме, а на сборке читать его незачем. Без turbopackIgnore
  // Turbopack считает путь динамическим и кладёт в standalone весь проект.
  return path.isAbsolute(raw) ? raw : path.resolve(/* turbopackIgnore: true */ process.cwd(), raw);
}

export function openDatabase(): DatabaseSync | null {
  const state = holder();
  const file = resolveDatabasePath(getServerEnv().DATABASE_PATH);

  if (state.db && state.file === file) return state.db;
  // Путь совпадает и метка сбоя стоит — база уже не открылась в этом процессе,
  // повторные попытки на каждый запрос только тормозят диалог.
  if (state.failure && state.file === file) return null;

  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('pragma journal_mode = wal');
    db.exec('pragma busy_timeout = 2000');
    applyMigrations(db);
    state.db = db;
    state.file = file;
    state.failure = null;
    return db;
  } catch (error) {
    state.db = null;
    state.file = file;
    state.failure = error instanceof Error ? error.message : String(error);
    return null;
  }
}

export interface DbStatus {
  ok: boolean;
  detail: string;
}

export function dbStatusSync(): DbStatus {
  const file = resolveDatabasePath(getServerEnv().DATABASE_PATH);
  const state = holder();
  const db = openDatabase();

  if (!db) {
    return {
      ok: false,
      detail: `sqlite недоступен (${state.failure ?? 'не удалось открыть'}) — история не сохраняется`,
    };
  }

  try {
    const row = db.prepare('select count(*) as count from messages').get() as
      | { count: number | string }
      | undefined;
    return {
      ok: true,
      detail: `sqlite: ${file}, сообщений ${String(row?.count ?? 0)}`,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, detail: `sqlite повреждена (${reason}) — история не сохраняется` };
  }
}

export async function dbStatus(): Promise<DbStatus> {
  return dbStatusSync();
}

export async function listMessages(slug: string): Promise<StoredMessageRow[]> {
  const db = openDatabase();
  if (!db) return [];

  const rows = db
    .prepare(
      'select id, role, content, created_at from messages where character_slug = ? order by id desc limit ?',
    )
    .all(slug, MAX_HISTORY_MESSAGES) as unknown as StoredMessageRow[];

  return rows.reverse();
}

export async function appendMessage(
  slug: string,
  role: 'user' | 'character',
  content: string,
): Promise<void> {
  const db = openDatabase();
  if (!db) return;

  db.prepare('insert into messages (character_slug, role, content) values (?, ?, ?)').run(
    slug,
    role,
    content,
  );
}

export async function clearMessages(slug: string): Promise<number> {
  const db = openDatabase();
  if (!db) return 0;

  const result = db.prepare('delete from messages where character_slug = ?').run(slug);
  return Number(result.changes);
}

// Только для тестов: закрыть соединение и забыть путь, чтобы следующий тест открыл своё.
export function closeDatabase(): void {
  const state = holder();
  state.db?.close();
  state.db = null;
  state.file = null;
  state.failure = null;
}
