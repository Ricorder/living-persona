export interface Migration {
  version: number;
  name: string;
  sql: string;
}

// Миграции живут в коде, а не в *.sql на диске: standalone-сборка Next не копирует
// произвольные каталоги в образ, и чтение с диска в контейнере сломалось бы тихо.
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'messages',
    sql: `
create table if not exists messages (
  id integer primary key autoincrement,
  character_slug text not null,
  role text not null check (role in ('user', 'character')),
  content text not null check (length(content) > 0),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create index if not exists messages_slug_id_idx on messages (character_slug, id);
`,
  },
];
