import { access, constants } from 'node:fs/promises';
import { createChatProvider } from '@/shared/ai';
import type { ServerEnv } from '@/shared/config/env';
import { getServerEnv } from '@/shared/config/env';
import { dbStatus } from '@/shared/db/sqlite';
import type { HealthReport } from '@/shared/types/health';

async function isExecutable(binary: string): Promise<boolean> {
  try {
    await access(binary, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function probeRetrieval(env: ServerEnv): Promise<HealthReport['retrieval']> {
  if (!env.RETRIEVAL_ENABLED) {
    return { enabled: false, model: env.RETRIEVAL_MODEL, ok: false, detail: 'поиск выключен' };
  }

  try {
    const response = await fetch(`${env.OLLAMA_BASE_URL.replace(/\/+$/, '')}/api/tags`, {
      cache: 'no-store',
    });
    const payload = (await response.json()) as { models?: Array<{ name?: string }> };
    const wanted = env.RETRIEVAL_MODEL.split(':')[0];
    const found = (payload.models ?? []).some(
      (model) => (model.name ?? '').split(':')[0] === wanted,
    );

    return found
      ? {
          enabled: true,
          model: env.RETRIEVAL_MODEL,
          ok: true,
          detail: `эмбеддинг-модель ${env.RETRIEVAL_MODEL} готова`,
        }
      : {
          enabled: true,
          model: env.RETRIEVAL_MODEL,
          ok: false,
          detail: `эмбеддинг-модель ${env.RETRIEVAL_MODEL} не скачана (ollama pull ${env.RETRIEVAL_MODEL}); работает лексический запасной путь`,
        };
  } catch {
    return {
      enabled: true,
      model: env.RETRIEVAL_MODEL,
      ok: false,
      detail: 'Ollama недоступна для эмбеддингов; работает лексический запасной путь',
    };
  }
}

export async function GET(): Promise<Response> {
  const env = getServerEnv();
  const provider = createChatProvider(env);

  const [llm, sayReady, afconvertReady, retrieval, db] = await Promise.all([
    provider.health(),
    isExecutable(env.TTS_SAY_BIN),
    isExecutable(env.TTS_AFCONVERT_BIN),
    probeRetrieval(env),
    dbStatus(),
  ]);

  const ttsOk = sayReady && afconvertReady;
  const missingTtsBins = [
    !sayReady && env.TTS_SAY_BIN,
    !afconvertReady && env.TTS_AFCONVERT_BIN,
  ].filter((item): item is string => typeof item === 'string');

  return Response.json(
    {
      llm: { provider: provider.id, model: provider.model, ...llm },
      tts: {
        provider: env.TTS_PROVIDER,
        ok: ttsOk,
        detail: ttsOk
          ? `${env.TTS_SAY_BIN} доступен`
          : `не найдены исполняемые файлы: ${missingTtsBins.join(', ')} — портрет будет молчать`,
      },
      retrieval,
      db,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
