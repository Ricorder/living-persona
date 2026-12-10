import type { ServerEnv } from '../config/env';
import type {
  ChatCompletionRequest,
  ChatProvider,
  ChatStreamChunk,
  ProviderHealth,
} from './chat-provider.types';

export interface BackendDecision {
  useReplay: boolean;
  detail: string;
}

interface CachedDecision extends BackendDecision {
  key: string;
  until: number;
}

const DECISION_KEY = '__lpBackendDecision';

interface DecisionHolder {
  current: CachedDecision | null;
}

// Кэш решения живёт на globalThis, а не в переменной модуля: Next собирает
// instrumentation и маршруты в разные графы модулей, и при переменной модуля
// прогрев на старте не доходит до первого запроса — meta-событие показывает
// модель, хотя отвечает набор записей.
function decisionHolder(): DecisionHolder {
  const scope = globalThis as Record<string, unknown>;
  if (!scope[DECISION_KEY]) scope[DECISION_KEY] = { current: null };
  return scope[DECISION_KEY] as DecisionHolder;
}

function probeKey(env: ServerEnv): string {
  return `${env.OLLAMA_BASE_URL}|${env.OLLAMA_MODEL}`;
}

// Инвалидация нужна, чтобы Ollama, запущенная уже после старта приложения,
// подхватилась без перезапуска сервера.
export function resetBackendDecision(): void {
  decisionHolder().current = null;
}

export function cachedBackendDecision(): BackendDecision | null {
  const decision = decisionHolder().current;
  return decision ? { useReplay: decision.useReplay, detail: decision.detail } : null;
}

export async function resolveChatBackend(
  env: ServerEnv,
  probe: () => Promise<ProviderHealth>,
): Promise<BackendDecision> {
  if (env.LLM_PROVIDER === 'replay') {
    return { useReplay: true, detail: 'LLM_PROVIDER=replay: ответы берутся из записей' };
  }

  if (env.LLM_PROVIDER === 'ollama') {
    const health = await probe();
    return {
      useReplay: false,
      detail: health.ok
        ? health.detail
        : `${health.detail} (LLM_PROVIDER=ollama — на записи не переключаемся)`,
    };
  }

  const key = probeKey(env);
  const holder = decisionHolder();
  const decision = holder.current;
  if (decision && decision.key === key && Date.now() < decision.until) {
    return { useReplay: decision.useReplay, detail: decision.detail };
  }

  const health = await probe();
  const next: BackendDecision = health.ok
    ? { useReplay: false, detail: health.detail }
    : { useReplay: true, detail: `модель недоступна (${health.detail}) — отвечаем записями` };

  holder.current = { key, until: Date.now() + env.LLM_PROBE_TTL_MS, ...next };
  return next;
}

// Обёртка «модель или запись». Выбор бэкенда асинхронный, но решён ещё до первого
// запроса: instrumentation греет проб на старте сервера, поэтому model в meta-событии
// и в индикаторе состояния показывает реально работающий слой.
export class AutoChatProvider implements ChatProvider {
  readonly id = 'auto';
  private useReplay = false;

  constructor(
    private readonly primary: ChatProvider,
    private readonly fallback: ChatProvider,
    private readonly env: ServerEnv,
    private readonly probe: () => Promise<ProviderHealth>,
  ) {}

  get model(): string {
    // Маршрут отдаёт meta-событие ДО первого куска стрима, поэтому читать надо
    // общее кэшированное решение, а не поле инстанса: оно проставляется только
    // внутри stream(). Иначе в meta будет имя модели, хотя отвечает набор записей.
    const cached = cachedBackendDecision();
    const replay = cached ? cached.useReplay : this.useReplay;
    return replay ? this.fallback.model : this.primary.model;
  }

  get active(): ChatProvider {
    return this.useReplay ? this.fallback : this.primary;
  }

  async *stream(request: ChatCompletionRequest): AsyncIterable<ChatStreamChunk> {
    const { useReplay } = await resolveChatBackend(this.env, this.probe);
    this.useReplay = useReplay;
    yield* this.active.stream(request);
  }

  async health(): Promise<ProviderHealth> {
    const resolved = await resolveChatBackend(this.env, this.probe);
    this.useReplay = resolved.useReplay;

    if (resolved.useReplay) {
      const fallbackHealth = await this.fallback.health();
      return {
        ok: fallbackHealth.ok,
        detail: `${resolved.detail}${fallbackHealth.ok ? '' : `; записи тоже недоступны: ${fallbackHealth.detail}`}`,
      };
    }

    return { ok: true, detail: resolved.detail };
  }
}
