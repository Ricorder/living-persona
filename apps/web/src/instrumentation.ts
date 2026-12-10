import { createChatProvider } from '@/shared/ai';
import { getServerEnv } from '@/shared/config/env';

const WARMUP_PROMPT = 'Ответь одним словом: готово.';

// Проб запускается на старте сервера, а не на первом запросе: решение «модель или
// запись» должно быть принято до того, как приложение начнёт отдавать meta-события.
async function resolveBackend(): Promise<void> {
  const env = getServerEnv();
  const startedAt = Date.now();
  const provider = createChatProvider(env);
  const health = await provider.health();
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  if (health.ok) {
    console.log(`[startup] ${provider.id}: ${health.detail} (за ${seconds} с)`);
  } else {
    console.warn(`[startup] ${provider.id}: ${health.detail} (за ${seconds} с)`);
  }
}

async function warmUpModel(): Promise<void> {
  const env = getServerEnv();
  if (env.LLM_PROVIDER === 'replay') return;

  const startedAt = Date.now();
  try {
    const response = await fetch(`${env.OLLAMA_BASE_URL.replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.OLLAMA_MODEL,
        stream: false,
        think: false,
        keep_alive: env.OLLAMA_KEEP_ALIVE,
        messages: [{ role: 'user', content: WARMUP_PROMPT }],
        options: { num_predict: 1 },
      }),
    });

    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    if (response.ok) {
      console.log(`[warmup] модель ${env.OLLAMA_MODEL} загружена в память за ${seconds} с`);
    } else {
      console.warn(`[warmup] модель не прогрета: HTTP ${response.status} за ${seconds} с`);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[warmup] Ollama недоступна (${reason}) — включается режим записей`);
  }
}

async function checkDatabase(): Promise<void> {
  const env = getServerEnv();
  const file = env.DATABASE_PATH;
  try {
    // Открытие само накатывает миграции, поэтому здесь только лог: база создаётся
    // при первом обращении, и отсутствующий файл — не ошибка.
    const { openDatabase } = await import('@/shared/db/sqlite');
    const db = openDatabase();
    console.log(
      db
        ? `[db] sqlite готова: ${file}`
        : `[db] sqlite недоступна (${file}) — история диалога не сохраняется`,
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[db] sqlite недоступна (${file}): ${reason} — история диалога не сохраняется`);
  }
}

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  const env = getServerEnv();

  void checkDatabase();
  void resolveBackend();

  if (!env.LLM_WARMUP_ON_START || env.LLM_PROVIDER === 'replay') return;

  // Намеренно не ждём: загрузка весов занимает десятки секунд, а сервер должен
  // начать отвечать сразу.
  void warmUpModel();
}
