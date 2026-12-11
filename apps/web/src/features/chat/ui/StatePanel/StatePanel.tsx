'use client';

import { cx } from '@/shared/lib/cx';
import { Button } from '@/shared/ui/Button/Button';
import styles from './StatePanel.module.css';
import type { StatePanelProps } from './StatePanel.types';

const FEEDBACK: ReadonlyArray<{ signal: string; label: string; title: string }> = [
  { signal: 'shorter', label: 'короче', title: 'Ответы стали короче' },
  { signal: 'longer', label: 'подробнее', title: 'Ответы стали развёрнутее' },
  { signal: 'more-initiative', label: 'чаще сам', title: 'Персонаж чаще сам начинает темы' },
  { signal: 'less-initiative', label: 'реже сам', title: 'Персонаж реже начинает темы' },
  { signal: 'warmer', label: 'теплее', title: 'Тон стал теплее' },
  { signal: 'cooler', label: 'сдержаннее', title: 'Тон стал сдержаннее' },
];

const PARAM_LABEL: Record<string, string> = {
  initiative: 'инициатива',
  verbosity: 'длина',
  warmth: 'теплота',
};

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function StatePanel({ state, onFeedback, onReset, busy }: StatePanelProps) {
  if (!state) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.title}>Что происходит внутри</h2>
        <p className={styles.hint}>Состояние ещё не загружено.</p>
      </section>
    );
  }

  const topics = Object.entries(state.params.topicWeights ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return (
    <section className={styles.panel} aria-label="Состояние персонажа">
      <div className={styles.section}>
        <h2 className={styles.title}>Настроение и его причины</h2>
        {state.mood ? (
          <p className={styles.hint}>
            {state.mood.label} · тон {state.mood.valence.toFixed(2)} · возбуждение{' '}
            {state.mood.arousal.toFixed(2)}
          </p>
        ) : (
          <p className={styles.hint}>Настроение не читается: база недоступна.</p>
        )}

        <ul className={styles.list}>
          {state.moodEvents.length === 0 ? <li>Пока ничего не двигало настроение.</li> : null}
          {state.moodEvents.map((event) => (
            <li key={`${event.at}-${event.title}`} className={styles.listRow}>
              <span title={event.detail}>{event.title}</span>
              <span className={cx(styles.delta, event.delta < 0 && styles.deltaNeg)}>
                {event.delta > 0 ? '+' : ''}
                {event.delta.toFixed(2)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.section}>
        <h2 className={styles.title}>Как он сейчас общается</h2>
        {Object.entries(PARAM_LABEL).map(([field, label]) => {
          const value = state.params[field as keyof typeof state.params] as number;
          return (
            <div key={field} className={styles.param}>
              <span>{label}</span>
              <span className={styles.bar}>
                <span className={styles.fill} style={{ width: percent(value) }} />
              </span>
              <span className={styles.value}>{percent(value)}</span>
            </div>
          );
        })}

        <div className={styles.buttons}>
          {FEEDBACK.map((item) => (
            <Button
              key={item.signal}
              size="sm"
              variant="ghost"
              disabled={busy}
              title={item.title}
              onClick={() => onFeedback(item.signal)}
            >
              {item.label}
            </Button>
          ))}
        </div>

        <p className={styles.hint}>
          Кнопки меняют только стиль в заданных пределах: характер, убеждения и круг людей персонажа
          они не переписывают.
        </p>
      </div>

      <div className={styles.section}>
        <h2 className={styles.title}>Важные темы сейчас</h2>
        <ul className={styles.list}>
          {topics.map(([name, weight]) => (
            <li key={name} className={styles.listRow}>
              <span className={styles.topTopic}>{name}</span>
              <span className={styles.delta}>{weight.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.section}>
        <h2 className={styles.title}>Истории и память</h2>
        <ul className={styles.list}>
          {state.stories.map((arc) => (
            <li key={arc.slug} className={styles.listRow}>
              <span title={arc.detail}>{arc.title}</span>
              <span className={styles.delta}>{STAGE[arc.stage] ?? arc.stage}</span>
            </li>
          ))}
        </ul>
        <p className={styles.hint}>
          Сохранено о собеседнике: {state.memory.facts}. Последняя встреча была{' '}
          {state.session.hoursAway} ч назад — за это время у персонажа прошли свои события.
        </p>
      </div>

      <div className={styles.section}>
        <h2 className={styles.title}>Сброс</h2>
        <div className={styles.buttons}>
          <Button size="sm" variant="quiet" disabled={busy} onClick={() => onReset('params')}>
            стиль
          </Button>
          <Button size="sm" variant="quiet" disabled={busy} onClick={() => onReset('mood')}>
            настроение
          </Button>
          <Button size="sm" variant="quiet" disabled={busy} onClick={() => onReset('memory')}>
            память
          </Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={() => onReset('all')}>
            всё
          </Button>
        </div>
      </div>
    </section>
  );
}

const STAGE: Record<string, string> = {
  seed: 'заготовка',
  open: 'завязка',
  developing: 'развивается',
  resolved: 'завершена',
};
