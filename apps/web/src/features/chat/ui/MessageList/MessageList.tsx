'use client';

import type { ChatMessage } from '@lp/contracts';
import { useEffect, useRef } from 'react';
import { cx } from '@/shared/lib/cx';
import styles from './MessageList.module.css';
import type { MessageListProps } from './MessageList.types';

const KIND_LABEL: Record<string, string> = {
  story: 'история продвинулась',
  note: 'пока вас не было',
  news: 'внешний источник',
};

function metaTitle(message: ChatMessage): string | null {
  const meta = message.meta;
  if (!meta) return null;
  const title = typeof meta.title === 'string' ? meta.title : null;
  return title;
}

export function MessageList({ messages, personaName, streaming }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: прокрутка на каждое новое сообщение
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages]);

  return (
    <div className={styles.list}>
      {messages.map((message, index) => {
        const isCharacter = message.role === 'character';
        const isStreamingTail = streaming && isCharacter && index === messages.length - 1;

        if (
          isCharacter &&
          message.kind === 'text' &&
          message.content.length === 0 &&
          isStreamingTail
        ) {
          return (
            <div key={message.id} className={cx(styles.row, styles.character)}>
              <span className={styles.author}>{personaName}</span>
              <span className={styles.pending} role="status" aria-label="персонаж обдумывает ответ">
                <span className={styles.dot} />
                <span className={styles.dot} />
                <span className={styles.dot} />
              </span>
            </div>
          );
        }

        if (message.content.length === 0) return null;

        // Отметки о жизни и продвижении историй — не реплика, а запись о событии:
        // они обязаны визуально отличаться и от вопроса, и от ответа.
        if (message.kind === 'story' || message.kind === 'note') {
          return (
            <div key={message.id} className={cx(styles.row, styles.event)}>
              <span className={styles.eventLabel}>
                {KIND_LABEL[message.kind] ?? 'событие'}
                {metaTitle(message) ? ` · ${metaTitle(message)}` : ''}
              </span>
              <p className={styles.eventText}>{message.content}</p>
            </div>
          );
        }

        return (
          <div
            key={message.id}
            className={cx(styles.row, isCharacter ? styles.character : styles.user)}
          >
            <span className={styles.author}>{isCharacter ? personaName : 'вы'}</span>
            <div className={styles.bubble}>
              {message.content}
              {isStreamingTail ? <span className={styles.caret} /> : null}
            </div>
          </div>
        );
      })}

      <div ref={bottomRef} />
    </div>
  );
}
