'use client';

import { type KeyboardEvent, useCallback } from 'react';
import { Button } from '@/shared/ui/Button/Button';
import styles from './Composer.module.css';
import type { ComposerProps } from './Composer.types';

export function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  busy,
  placeholder,
  maxLength,
}: ComposerProps) {
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
      event.preventDefault();
      if (!busy && value.trim().length > 0) onSubmit();
    },
    [busy, onSubmit, value],
  );

  const canSend = !busy && value.trim().length > 0;

  return (
    <div className={styles.composer}>
      <div className={styles.interim}>
        <span className={styles.hint}>
          Enter — отправить, Shift + Enter — новая строка. Беседа сохраняется в базе на этом
          компьютере; «Начать заново» очищает её.
        </span>
      </div>

      <div className={styles.row}>
        <textarea
          className={styles.field}
          value={value}
          rows={2}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={busy}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />

        <div className={styles.actions}>
          {busy ? (
            <Button variant="danger" onClick={onStop} title="Прервать генерацию ответа">
              Стоп
            </Button>
          ) : null}

          <Button variant="primary" onClick={onSubmit} disabled={!canSend}>
            Сказать
          </Button>
        </div>
      </div>

      <span className={styles.counter}>
        {value.length} / {maxLength}
      </span>
    </div>
  );
}
