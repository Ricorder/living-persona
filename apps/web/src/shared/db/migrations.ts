export interface Migration {
  version: number;
  name: string;
  sql: string;
}

// Миграции живут в коде, а не в *.sql на диске: standalone-сборка Next не копирует
// произвольные каталоги в образ, и чтение с диска в контейнере сломалось бы тихо.
//
// Слои данных разделены намеренно — это требование задания:
//   устойчивые черты  — JSON-карточка персонажа, в базе её нет
//   текущее состояние — mood_state плюс журнал причин mood_events
//   память о событиях — facts, story_arcs, life_events, sessions, messages
//   настройки общения — persona_params плюс adaptation_log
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
  {
    version: 2,
    name: 'sessions-and-message-kinds',
    sql: `
-- Разговоры идут один за другим, и между ними у персонажа проходит жизнь.
create table if not exists sessions (
  id integer primary key autoincrement,
  persona_slug text not null,
  started_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  summary text not null default ''
);

create index if not exists sessions_persona_idx on sessions (persona_slug, id);

-- kind отделяет реплику персонажа от новости и от системной отметки: интерфейс
-- обязан различать, что есть что.
alter table messages add column session_id integer references sessions(id);
alter table messages add column kind text not null default 'text';
alter table messages add column meta text;
`,
  },
  {
    version: 3,
    name: 'mood',
    sql: `
-- Текущее настроение: две оси и ярлык. Одна строка на персонажа.
create table if not exists mood_state (
  persona_slug text primary key,
  valence real not null,
  arousal real not null,
  label text not null,
  cause text not null,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Журнал причин. Связь «событие -> изменение настроения» должна показываться,
-- а не угадываться по ответам.
create table if not exists mood_events (
  id integer primary key autoincrement,
  persona_slug text not null,
  kind text not null,
  title text not null,
  detail text not null default '',
  delta_valence real not null,
  delta_arousal real not null,
  before_valence real not null,
  before_arousal real not null,
  after_valence real not null,
  after_arousal real not null,
  source text not null check (source in ('life', 'conversation', 'news', 'seed', 'reset')),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create index if not exists mood_events_persona_idx on mood_events (persona_slug, id);
`,
  },
  {
    version: 4,
    name: 'memory',
    sql: `
-- Что известно о собеседнике, о самом персонаже и о его людях.
create table if not exists facts (
  id integer primary key autoincrement,
  persona_slug text not null,
  subject text not null check (subject in ('user', 'persona', 'friend')),
  subject_key text not null,
  claim text not null,
  confidence real not null default 0.6,
  source_message_id integer,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  unique (persona_slug, subject, subject_key, claim)
);

create index if not exists facts_persona_subject_idx on facts (persona_slug, subject, id);

-- Собственные истории персонажа: завязка, развитие, исход.
create table if not exists story_arcs (
  id integer primary key autoincrement,
  persona_slug text not null,
  slug text not null,
  title text not null,
  stage text not null check (stage in ('seed', 'open', 'developing', 'resolved')),
  detail text not null default '',
  turns_since_progress integer not null default 0,
  opened_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  progressed_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  unique (persona_slug, slug)
);

-- Что происходит в жизни персонажа между разговорами и двигает настроение.
create table if not exists life_events (
  id integer primary key autoincrement,
  persona_slug text not null,
  title text not null,
  detail text not null default '',
  happened_on text not null,
  applied integer not null default 0,
  unique (persona_slug, happened_on, title)
);
`,
  },
  {
    version: 5,
    name: 'adaptation',
    sql: `
-- Параметры общения. Меняются сигналами из разговора и обратной связью в заданных
-- пределах и сбрасываются одной командой.
create table if not exists persona_params (
  persona_slug text primary key,
  initiative real not null,
  verbosity real not null,
  warmth real not null,
  topic_weights text not null,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Чем именно был изменён каждый параметр: без этого адаптацию не проверить.
create table if not exists adaptation_log (
  id integer primary key autoincrement,
  persona_slug text not null,
  signal text not null,
  field text not null,
  before_value real not null,
  after_value real not null,
  detail text not null default '',
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`,
  },
  {
    version: 6,
    name: 'news',
    sql: `
-- Кэш внешних новостей. При недоступности сервиса лента остаётся из последнего
-- успешного захода, а переписка при этом не теряется.
create table if not exists news_items (
  id integer primary key autoincrement,
  persona_slug text not null,
  external_id text not null,
  title text not null,
  url text not null,
  source text not null,
  published_at text not null,
  fetched_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  origin text not null check (origin in ('remote', 'fixture')),
  unique (persona_slug, external_id)
);

create index if not exists news_persona_published_idx on news_items (persona_slug, published_at);

create table if not exists news_state (
  persona_slug text primary key,
  last_attempt_at text,
  last_success_at text,
  last_error text
);
`,
  },
];
