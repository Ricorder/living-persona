'use client';

import { useEffect, useRef } from 'react';
import { cx } from '@/shared/lib/cx';
import styles from './MessageList.module.css';
import type { MessageListProps } from './MessageList.types';

export function MessageList({ messages, characterName, streaming }: MessageListProps) {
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

        if (isCharacter && message.content.length === 0 && isStreamingTail) {
          return (
            <div key={message.id} className={cx(styles.row, styles.character)}>
              <span className={styles.author}>{characterName}</span>
              <span className={styles.pending} role="status" aria-label="персонаж обдумывает ответ">
                <span className={styles.dot} />
                <span className={styles.dot} />
                <span className={styles.dot} />
              </span>
            </div>
          );
        }

        if (message.content.length === 0) return null;

        return (
          <div
            key={message.id}
            className={cx(styles.row, isCharacter ? styles.character : styles.user)}
          >
            <span className={styles.author}>{isCharacter ? characterName : 'вы'}</span>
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
