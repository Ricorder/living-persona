'use client';

import { MAX_USER_INPUT_CHARS } from '@lp/contracts';
import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { cx } from '@/shared/lib/cx';
import { emotionFromText } from '@/shared/lib/emotion';
import { Button } from '@/shared/ui/Button/Button';
import { TalkingAvatar } from '@/widgets/talking-avatar/TalkingAvatar';
import { useCharacterChat } from '../../model/useCharacterChat';
import { useSpeechPlayback } from '../../model/useSpeechPlayback';
import { useSystemHealth } from '../../model/useSystemHealth';
import { Composer } from '../Composer/Composer';
import { MessageList } from '../MessageList/MessageList';
import styles from './ChatPanel.module.css';
import type { ChatPanelProps } from './ChatPanel.types';

export function ChatPanel({ character }: ChatPanelProps) {
  const { messages, status, error, send, interrupt, clear } = useCharacterChat({ character });
  const {
    speak,
    stop: stopSpeech,
    unlock,
    getLipSync,
    speaking,
    preparing,
    error: speechError,
    lastSpeech,
    lipSyncMode,
  } = useSpeechPlayback();
  const health = useSystemHealth();

  const [draft, setDraft] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);

  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;

  const handleSubmit = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (text.length === 0) return;

      setDraft('');
      unlock();
      stopSpeech();

      const reply = await send(text);
      if (reply.length > 0 && autoSpeakRef.current) {
        await speak(reply, character.voice);
      }
    },
    [character.voice, send, speak, stopSpeech, unlock],
  );

  const lastReply = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message && message.role === 'character' && message.content.trim().length > 0) {
        return message.content;
      }
    }
    return '';
  }, [messages]);

  const emotion = useMemo(() => emotionFromText(lastReply), [lastReply]);
  const streaming = status === 'streaming';

  const statusLabel = streaming
    ? 'обдумывает ответ'
    : preparing
      ? 'набирает голос'
      : speaking
        ? 'говорит'
        : 'слушает вас';

  return (
    <div className={styles.layout}>
      <aside className={styles.stage}>
        <TalkingAvatar
          appearance={character.appearance}
          emotion={emotion}
          speaking={speaking}
          getLipSync={getLipSync}
          size="lg"
          label={`Портрет персонажа ${character.name}`}
        />

        <div className={styles.identity}>
          <h1 className={styles.name}>{character.name}</h1>
          <p className={styles.title}>{character.title}</p>
          <p className={styles.years}>{character.yearsLabel}</p>
        </div>

        <div className={styles.stageControls}>
          <Button
            size="sm"
            active={autoSpeak}
            onClick={() => setAutoSpeak((current) => !current)}
            title="Проигрывать ответ голосом автоматически"
          >
            {autoSpeak ? 'Озвучка: вкл' : 'Озвучка: выкл'}
          </Button>
          <Button
            size="sm"
            onClick={() => void speak(lastReply, character.voice)}
            disabled={lastReply.length === 0 || speaking || preparing}
          >
            Повторить вслух
          </Button>
          <Button size="sm" variant="quiet" onClick={clear}>
            Начать заново
          </Button>
        </div>

        {speaking || preparing ? (
          <Button size="sm" variant="danger" onClick={stopSpeech}>
            Остановить речь
          </Button>
        ) : null}

        <p className={styles.stageNote}>
          {lastSpeech
            ? `Реплика ${Math.round(lastSpeech.durationMs / 100) / 10} с · меток артикуляции ${lastSpeech.cues.length} · рот: ${
                lipSyncMode === 'cues' ? 'по меткам артикуляции' : 'по громкости'
              }`
            : // До ответа пробика состояние неизвестно, и утверждать «голос недоступен»
              // было бы враньём: показываем ожидание.
              health.checked
              ? health.ttsOk
                ? 'Рот портрета движется по звуку, который синтезирует сервер.'
                : 'Голос недоступен на этом сервере — портрет сейчас молчит.'
              : 'Проверяем, чем сервер может говорить…'}
        </p>
      </aside>

      <section className={styles.conversation}>
        <header className={styles.header}>
          <Link href="/" className={styles.back}>
            ← Все персонажи
          </Link>

          <span className={cx(styles.status, (streaming || speaking) && styles.statusActive)}>
            <span className={styles.statusDot} />
            {statusLabel}
          </span>

          <span
            className={cx(
              styles.health,
              health.checked && (health.llmOk ? styles.healthOk : styles.healthBad),
            )}
            title={health.detail}
          >
            <span className={styles.healthDot} />
            {health.detail}
          </span>
        </header>

        {error || speechError ? (
          <div className={styles.banner}>
            <span className={styles.bannerTitle}>Не получилось</span>
            <span>{error ?? speechError}</span>
          </div>
        ) : null}

        <div className={styles.scroll}>
          <MessageList messages={messages} characterName={character.name} streaming={streaming} />
        </div>

        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={() => void handleSubmit(draft)}
          onStop={interrupt}
          busy={streaming}
          placeholder={`Спросите что-нибудь у персонажа «${character.name}»…`}
          maxLength={MAX_USER_INPUT_CHARS}
        />
      </section>
    </div>
  );
}
