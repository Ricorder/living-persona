'use client';

import type { ChatMessage } from '@lp/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readChatStream } from '@/shared/lib/sse';
import type { CharacterChat, UseCharacterChatOptions } from './chat.types';

function createId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Начальное состояние формируется во время рендера, поэтому идентификатор обязан быть
// детерминированным: crypto.randomUUID() и Date.now() в Next.js с cacheComponents
// считаются нестабильными API и выталкивают поддерево в динамическую часть страницы.
function greetingMessage(slug: string, content: string): ChatMessage {
  return {
    id: `greeting-${slug}`,
    role: 'character',
    content,
    createdAt: 0,
  };
}

export function useCharacterChat({ character }: UseCharacterChatOptions): CharacterChat {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    greetingMessage(character.slug, character.greeting),
  ]);
  const [status, setStatus] = useState<CharacterChat['status']>('idle');
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const messagesRef = useRef<ChatMessage[]>(messages);

  // История для запроса берётся отсюда, а не из колбэка setMessages: React вызывает
  // апдейтер отложенно, и собранный внутри него массив к моменту fetch ещё пуст.
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setMessages([greetingMessage(character.slug, character.greeting)]);
    setStatus('idle');
    setError(null);
  }, [character]);

  // История живёт в Postgres и подхватывается после гидрации: читать её во время
  // рендера нельзя, иначе серверная разметка разойдётся с клиентской.
  useEffect(() => {
    let cancelled = false;

    const load = async (): Promise<void> => {
      try {
        const response = await fetch(`/api/history/${encodeURIComponent(character.slug)}`, {
          cache: 'no-store',
        });
        if (!response.ok || cancelled) return;

        const payload = (await response.json()) as { messages?: ChatMessage[] };
        if (cancelled) return;

        const stored = payload.messages;
        if (Array.isArray(stored) && stored.length > 0) {
          setMessages([greetingMessage(character.slug, character.greeting), ...stored]);
        }
      } catch {
        // база недоступна — начинаем с приветствия, сам диалог продолжает работать
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [character.slug, character.greeting]);

  const interrupt = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus((current) => (current === 'streaming' ? 'idle' : current));
  }, []);

  const clear = useCallback(() => {
    interrupt();
    setMessages([greetingMessage(character.slug, character.greeting)]);
    setError(null);
    void fetch(`/api/history/${encodeURIComponent(character.slug)}`, { method: 'DELETE' }).catch(
      () => undefined,
    );
  }, [character, interrupt]);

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
        content: trimmed,
        createdAt: Date.now(),
      };
      const replyId = createId();

      const history = [...messagesRef.current, userMessage].map((message) => ({
        role: message.role,
        content: message.content,
      }));

      setMessages((current) => [
        ...current,
        userMessage,
        {
          id: replyId,
          role: 'character',
          content: '',
          createdAt: Date.now(),
        } satisfies ChatMessage,
      ]);

      setStatus('streaming');
      setError(null);

      let reply = '';

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ characterSlug: character.slug, messages: history }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const detail = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(detail?.error ?? `Сервер ответил ${response.status}`);
        }

        for await (const event of readChatStream(response)) {
          if (event.type === 'delta') {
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
          throw new Error('Персонаж не ответил ни словом. Проверьте, что модель Ollama скачана.');
        }

        if (mountedRef.current) setStatus('idle');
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
    [character.slug],
  );

  return { messages, status, error, send, interrupt, clear };
}
