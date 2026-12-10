// Накатить миграции вручную: pnpm --filter web db:migrate [-- --db <путь>]
// Приложение делает это само при первом открытии базы; скрипт нужен для CI,
// образа Docker и для проверки «миграция применима к чистой базе».
// Запускается напрямую узлом: с Node 23 типы вырезаются без сборки.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/shared/db/migrations.ts';

const flagIndex = process.argv.indexOf('--db');
const fromArg = flagIndex >= 0 ? process.argv[flagIndex + 1] : undefined;
const rawPath = fromArg ?? process.env.DATABASE_PATH ?? 'data/persona.db';

const file = path.isAbsolute(rawPath) ? rawPath : path.resolve(process.cwd(), rawPath);
mkdirSync(path.dirname(file), { recursive: true });

const db = new DatabaseSync(file);
db.exec('pragma journal_mode = wal');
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

console.log(`база: ${file}`);
for (const migration of MIGRATIONS) {
  if (applied.has(migration.version)) {
    console.log(`пропускаю ${migration.name} — уже применена`);
    continue;
  }

  db.exec('begin');
  try {
    db.exec(migration.sql);
    db.prepare('insert into schema_migrations (version) values (?)').run(migration.version);
    db.exec('commit');
    console.log(`применил ${migration.version}_${migration.name}`);
  } catch (error) {
    db.exec('rollback');
    throw error;
  }
}

db.close();
console.log('миграции применены');
