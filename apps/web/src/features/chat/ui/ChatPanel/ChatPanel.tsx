'use client';

import { MAX_USER_INPUT_CHARS } from '@lp/contracts';
import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { PersonaDossier } from '@/features/persona/ui/PersonaDossier/PersonaDossier';
import { cx } from '@/shared/lib/cx';
import { emotionFromText } from '@/shared/lib/emotion';
import { Button } from '@/shared/ui/Button/Button';
import { TalkingAvatar } from '@/widgets/talking-avatar/TalkingAvatar';
import { usePersonaChat } from '../../model/usePersonaChat';
import { useSpeechPlayback } from '../../model/useSpeechPlayback';
import { useSystemHealth } from '../../model/useSystemHealth';
import { Composer } from '../Composer/Composer';
import { MessageList } from '../MessageList/MessageList';
import { StatePanel } from '../StatePanel/StatePanel';
import styles from './ChatPanel.module.css';
import type { ChatPanelProps } from './ChatPanel.types';

const ORIGIN_LABEL: Record<string, string> = {
  remote: 'из ленты',
  cache: 'из кэша',
  fixture: 'пример данных',
};

// Пять делений по шкале тона: настроение видно числом, а не только словом.
function tickState(index: number, valence: number): boolean {
  const position = (index - 2) * 0.5;
  return valence >= position - 0.25 && valence < position + 0.25;
}

export function ChatPanel({ persona }: ChatPanelProps) {
  const {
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
  } = usePersonaChat({ persona });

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
        await speak(reply, persona.voice);
      }
    },
    [persona.voice, send, speak, stopSpeech, unlock],
  );

  const lastReply = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (
        message &&
        message.kind === 'text' &&
        message.role === 'character' &&
        message.content.trim().length > 0
      ) {
        return message.content;
      }
    }
    return '';
  }, [messages]);

  // Настроение — источник аффекта портрета. Пока оно не прочитано (база недоступна
  // или это первая реплика), откатываемся к анализу текста ответа.
  const emotion = mood ? mood.emotion : emotionFromText(lastReply);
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
          appearance={persona.appearance}
          emotion={emotion}
          speaking={speaking}
          getLipSync={getLipSync}
          size="lg"
          label={`Портрет персонажа ${persona.name}`}
        />

        <div className={styles.identity}>
          <h1 className={styles.name}>{persona.name}</h1>
          <p className={styles.title}>{persona.occupation}</p>
          <p className={styles.years}>
            {persona.age} лет · {persona.city}, {persona.country}
          </p>
        </div>

        <div className={styles.mood}>
          <div className={styles.moodTop}>
            <span className={styles.moodLabel}>{mood ? mood.label : 'настроение не читается'}</span>
            <span className={styles.moodScale} aria-hidden>
              {[0, 1, 2, 3, 4].map((index) => (
                <span
                  key={index}
                  className={cx(
                    styles.moodTick,
                    mood && tickState(index, mood.valence) && styles.moodTickOn,
                    mood &&
                      mood.valence < -0.2 &&
                      tickState(index, mood.valence) &&
                      styles.moodTickBad,
                  )}
                />
              ))}
            </span>
          </div>
          <p className={styles.moodCause}>
            {mood
              ? `Причина: ${mood.cause}. Тон ${mood.valence.toFixed(2)}, возбуждение ${mood.arousal.toFixed(2)}.`
              : 'База состояния недоступна — персонаж отвечает так, как следует из карточки.'}
          </p>
        </div>

        {lastSignals.length > 0 ? (
          <p className={styles.signals}>
            Прочитано в вашей реплике: {lastSignals.join(', ')} — это повлияло на настроение.
          </p>
        ) : null}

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
            onClick={() => void speak(lastReply, persona.voice)}
            disabled={lastReply.length === 0 || speaking || preparing}
          >
            Повторить вслух
          </Button>
          <Button size="sm" variant="quiet" onClick={() => void clear()}>
            Начать заново
          </Button>
        </div>

        <p className={styles.stageNote}>
          {lastSpeech
            ? `Реплика ${Math.round(lastSpeech.durationMs / 100) / 10} с · меток артикуляции ${lastSpeech.cues.length} · рот: ${
                lipSyncMode === 'cues' ? 'по меткам артикуляции' : 'по громкости'
              }`
            : health.checked && !health.ttsOk
              ? 'Голос недоступен на этом сервере — портрет сейчас молчит.'
              : 'Рот портрета движется по звуку, который синтезирует сервер.'}
        </p>
      </aside>

      <section className={styles.conversation}>
        <header className={styles.header}>
          <Link href="/" className={styles.back}>
            ← Каталог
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
          <div className={styles.banner} role="alert">
            <span className={styles.bannerTitle}>Не получилось</span>
            <span>{error ?? speechError}</span>
          </div>
        ) : null}

        {state && state.news.items.length > 0 ? (
          <section className={styles.newsList} aria-label={`Новости: ${persona.city}`}>
            {state.news.items.slice(0, 3).map((item) => (
              <article
                key={item.id}
                className={cx(styles.newsItem, item.origin === 'fixture' && styles.newsFixture)}
              >
                <a
                  className={styles.newsLink}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {item.title}
                </a>
                <span className={styles.newsMeta}>
                  {item.source} · {item.publishedLabel} · {ORIGIN_LABEL[item.origin] ?? item.origin}{' '}
                  · открыть источник
                </span>
              </article>
            ))}
            <p className={styles.notice}>{state.news.reason}</p>
          </section>
        ) : null}

        <div className={styles.scroll}>
          <MessageList messages={messages} personaName={persona.name} streaming={streaming} />
        </div>

        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={() => void handleSubmit(draft)}
          onStop={interrupt}
          busy={streaming}
          placeholder={`Расскажите что-нибудь ${persona.shortName}…`}
          maxLength={MAX_USER_INPUT_CHARS}
        />
      </section>

      <aside className={styles.stateColumn}>
        <PersonaDossier persona={persona} />
        <StatePanel
          state={state}
          busy={streaming}
          onFeedback={(signal) => void sendFeedback(signal)}
          onReset={(what) => void reset(what)}
        />
      </aside>
    </div>
  );
}
