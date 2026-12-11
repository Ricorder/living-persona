import { z } from 'zod';

const ServerEnvSchema = z.object({
  // auto: пробуем локальную модель, при её недоступности уходим в записи. Так проект
  // проверяется без Ollama, а на машине с моделью работает по-настоящему.
  LLM_PROVIDER: z.enum(['auto', 'ollama', 'replay']).default('auto'),
  OLLAMA_BASE_URL: z.url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().min(1).default('qwen3:4b'),
  OLLAMA_KEEP_ALIVE: z.string().min(1).default('30m'),
  // Прогреть модель при старте сервера: иначе первый ответ ждёт загрузки весов.
  LLM_WARMUP_ON_START: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  LLM_MAX_TOKENS: z.coerce.number().int().min(64).max(4096).default(420),
  // Окно контекста модели. Дефолтных 4096 у Ollama не хватает на промпт + историю:
  // при переполнении середина разговора отбрасывается (context shift).
  LLM_CONTEXT_TOKENS: z.coerce.number().int().min(2048).max(32768).default(8192),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.6),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(5000).max(600000).default(180000),
  // Сколько держать вывод о доступности модели: «auto» не должен слать проб на каждый
  // запрос, но обязан подхватить Ollama, запущенную после старта приложения.
  LLM_PROBE_TTL_MS: z.coerce.number().int().min(0).max(600000).default(15000),

  // Печатать в лог сервера собранный промпт: устойчивую часть и изменчивый контекст.
  // Нужен, чтобы отличать «данные не дошли до модели» от «модель их проигнорировала».
  LLM_DEBUG_PROMPT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  // Поиск по фактам (RAG): подобранное подаётся отдельным сообщением после истории,
  // поэтому стабильный системный промпт остаётся в KV-кэше.
  // Если эмбеддинг-модель недоступна, автоматически включается лексический запасной путь.
  RETRIEVAL_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  RETRIEVAL_MODEL: z.string().min(1).default('bge-m3'),
  RETRIEVAL_TOP_K: z.coerce.number().int().min(0).max(40).default(5),
  RETRIEVAL_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.2),
  RETRIEVAL_RETRY_COOLDOWN_MS: z.coerce.number().int().min(0).max(3600000).default(120000),

  // Дополнительные карточки персонажей (относительно apps/web): файл, положенный
  // сюда, появляется в каталоге без пересборки.
  LP_PERSONA_LOCAL_DIR: z.string().min(1).default('data/personas'),

  // История диалога: файл SQLite относительно apps/web. Миграции накатываются при
  // первом открытии базы, повторный запуск безопасен.
  DATABASE_PATH: z.string().min(1).default('data/persona.db'),

  // Синтез речи (macOS). В Linux-контейнере этих бинарей нет — путь деградирует мягко
  // и показывается в индикаторе состояния.
  TTS_PROVIDER: z.enum(['macos-say']).default('macos-say'),
  TTS_FALLBACK_VOICE: z.string().min(1).default('Milena'),
  TTS_SAY_BIN: z.string().min(1).default('/usr/bin/say'),
  TTS_AFCONVERT_BIN: z.string().min(1).default('/usr/bin/afconvert'),
  TTS_SAMPLE_RATE: z.coerce.number().int().min(8000).max(48000).default(22050),

  // Режим записей: пауза между кусками стриминга, мс. Нуль — отдавать без задержки.
  REPLAY_CHUNK_DELAY_MS: z.coerce.number().int().min(0).max(500).default(40),

  // Новости: remote — ходить в ленты (с кэшем и снимком при сбое), fixture — только
  // кэш и снимок, off — ничего не читать и сразу показывать снимок.
  NEWS_MODE: z.enum(['remote', 'fixture', 'off']).default('remote'),
  NEWS_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(4000),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cached: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cached) return cached;

  const parsed = ServerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(env)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Переменные окружения заданы неверно — ${issues}`);
  }

  cached = parsed.data;
  return cached;
}

export function resetServerEnvCache(): void {
  cached = null;
}
