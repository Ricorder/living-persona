'use client';

import type { ChatMessage } from '@lp/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readChatStream } from '@/shared/lib/sse';
import type {
  CharacterChat,
  MoodView,
  PersonaStateView,
  UsePersonaChatOptions,
} from './chat.types';

function createId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Начальное состояние формируется во время рендера, поэтому идентификатор обязан быть
// детерминированным: crypto.randomUUID() и Date.now() в Next.js с cacheComponents
// считаются нестабильными API и выталкивают поддерево в динамическую часть страницы.
function greetingMessage(persona: UsePersonaChatOptions['persona']): ChatMessage {
  return {
    id: `greeting-${persona.slug}`,
    role: 'character',
    kind: 'text',
    content: persona.greeting,
    createdAt: 0,
    meta: { greeting: true },
  };
}

export function usePersonaChat({ persona }: UsePersonaChatOptions): CharacterChat {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [greetingMessage(persona)]);
  const [status, setStatus] = useState<CharacterChat['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const [mood, setMood] = useState<MoodView | null>(null);
  const [state, setState] = useState<PersonaStateView | null>(null);
  const [lastSignals, setLastSignals] = useState<string[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setMessages([greetingMessage(persona)]);
    setStatus('idle');
    setError(null);
  }, [persona]);

  const refreshState = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(`/api/state/${encodeURIComponent(persona.slug)}`, {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const payload = (await response.json()) as PersonaStateView;
      if (!mountedRef.current) return;
      setState(payload);
      if (payload.mood) setMood(payload.mood);
    } catch {
      // панель состояния не должна влиять на сам разговор
    }
  }, [persona.slug]);

  // Переписка живёт в базе сервера и подхватывается после гидрации: читать её во
  // время рендера нельзя, иначе серверная разметка разойдётся с клиентской.
  useEffect(() => {
    let cancelled = false;

    const load = async (): Promise<void> => {
      try {
        const response = await fetch(`/api/transcript/${encodeURIComponent(persona.slug)}`, {
          cache: 'no-store',
        });
        if (!response.ok || cancelled) return;

        const payload = (await response.json()) as { messages?: ChatMessage[] };
        if (cancelled || !Array.isArray(payload.messages) || payload.messages.length === 0) return;

        setMessages([greetingMessage(persona), ...payload.messages]);
      } catch {
        // база недоступна — начинаем с приветствия, диалог продолжает работать
      }
    };

    void load();
    void refreshState();
    return () => {
      cancelled = true;
    };
  }, [persona, refreshState]);

  const interrupt = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus((current) => (current === 'streaming' ? 'idle' : current));
  }, []);

  const clear = useCallback(async (): Promise<void> => {
    interrupt();
    setMessages([greetingMessage(persona)]);
    setError(null);
    await fetch(`/api/transcript/${encodeURIComponent(persona.slug)}`, { method: 'DELETE' }).catch(
      () => undefined,
    );
    await refreshState();
  }, [persona, interrupt, refreshState]);

  const send = useCallback(
    async (text: string): Promise<string> => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return '';

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const userMessage: ChatMessage = {
        id: createId(),
        role: 'user',
        kind: 'text',
        content: trimmed,
        createdAt: Date.now(),
        meta: null,
      };
      const replyId = createId();

      setMessages((current) => [
        ...current,
        userMessage,
        {
          id: replyId,
          role: 'character',
          kind: 'text',
          content: '',
          createdAt: Date.now(),
          meta: null,
        },
      ]);

      setStatus('streaming');
      setError(null);

      let reply = '';

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ personaSlug: persona.slug, message: trimmed }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const detail = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(detail?.error ?? `Сервер ответил ${response.status}`);
        }

        for await (const event of readChatStream(response)) {
          if (event.type === 'meta') {
            setMood(event.mood);
            setLastSignals(event.signals);
          } else if (event.type === 'note') {
            // Событие жизни или продвижение истории встаёт ПЕРЕД ответом: по времени
            // оно произошло раньше, чем персонаж начал говорить.
            const note: ChatMessage = {
              id: `${event.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              role: 'character',
              kind: event.kind,
              content: event.content,
              createdAt: Date.now(),
              meta: event.title ? { title: event.title } : null,
            };
            setMessages((current) => {
              const at = current.findIndex((message) => message.id === replyId);
              return at < 0
                ? [...current, note]
                : [...current.slice(0, at), note, ...current.slice(at)];
            });
          } else if (event.type === 'delta') {
            reply += event.text;
            const chunk = event.text;
            setMessages((current) =>
              current.map((message) =>
                message.id === replyId ? { ...message, content: message.content + chunk } : message,
              ),
            );
          } else if (event.type === 'done') {
            reply = event.content;
          } else if (event.type === 'error') {
            throw new Error(event.message);
          }
        }

        if (reply.trim().length === 0) {
          throw new Error(
            'Персонаж не ответил ни словом. Проверьте модель или включите LLM_PROVIDER=replay.',
          );
        }

        if (mountedRef.current) setStatus('idle');
        await refreshState();
        return reply;
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === 'AbortError') {
          if (mountedRef.current) setStatus('idle');
          return reply;
        }
        const message = caught instanceof Error ? caught.message : 'Неизвестная ошибка';
        if (mountedRef.current) {
          setError(message);
          setStatus('error');
          setMessages((current) => current.filter((item) => item.id !== replyId));
        }
        return '';
      }
    },
    [persona.slug, refreshState],
  );

  const sendFeedback = useCallback(
    async (signal: string): Promise<void> => {
      try {
        const response = await fetch(`/api/feedback/${encodeURIComponent(persona.slug)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signal }),
        });
        if (!response.ok) {
          const detail = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(detail?.error ?? `Сервер ответил ${response.status}`);
        }
        await refreshState();
      } catch (caught) {
        if (mountedRef.current) {
          setError(caught instanceof Error ? caught.message : 'Не удалось применить оценку');
        }
      }
    },
    [persona.slug, refreshState],
  );

  const reset = useCallback(
    async (what: 'params' | 'mood' | 'memory' | 'transcript' | 'all'): Promise<void> => {
      try {
        const response = await fetch(`/api/reset/${encodeURIComponent(persona.slug)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ what }),
        });
        if (!response.ok) throw new Error(`Сервер ответил ${response.status}`);

        if (what === 'transcript' || what === 'all') setMessages([greetingMessage(persona)]);
        await refreshState();
      } catch (caught) {
        if (mountedRef.current) {
          setError(caught instanceof Error ? caught.message : 'Сброс не прошёл');
        }
      }
    },
    [persona, refreshState],
  );

  return {
    messages,
    status,
    error,
    mood,
    state,
    lastSignals,
    send,
    interrupt,
    clear,
    sendFeedback,
    reset,
    refreshState,
  };
}
