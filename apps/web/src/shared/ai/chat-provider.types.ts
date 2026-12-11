export interface ChatTurn {
  role: 'user' | 'character';
  content: string;
}

export interface ChatCompletionRequest {
  system: string;
  turns: readonly ChatTurn[];
  // Дополнительное системное сообщение ПОСЛЕ истории: префикс (system + история)
  // остаётся неизменным, и Ollama переиспользует KV-кэш.
  trailingContext?: string | null;
  // Нужен слоям, которые выбирают ответ по персонажу (режим записей). Реальная модель
  // его игнорирует: персонаж уже описан в system.
  personaSlug?: string;
  maxTokens: number;
  contextTokens: number;
  temperature: number;
  timeoutMs: number;
}

export interface ChatStreamChunk {
  text: string;
  tokens?: number | null;
}

export interface ProviderHealth {
  ok: boolean;
  detail: string;
}

export interface ChatProvider {
  readonly id: string;
  readonly model: string;
  stream(request: ChatCompletionRequest): AsyncIterable<ChatStreamChunk>;
  health(): Promise<ProviderHealth>;
}
