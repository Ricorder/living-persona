'use client';

import { type CharacterCard, CharacterCardSchema } from '@lp/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cx } from '@/shared/lib/cx';
import { Button } from '@/shared/ui/Button/Button';
import { TalkingAvatar } from '@/widgets/talking-avatar/TalkingAvatar';
import {
  buildDraft,
  deleteCard,
  fetchLocalCards,
  type LocalCardSummary,
  saveCard,
} from '../../model/admin-api';
import { EMPTY_CARD_TEMPLATE, withDraftDefaults } from '../../model/draft-defaults';
import styles from './AdminPanel.module.css';
import type { AdminNotice, BusyKind, EditorParseResult } from './AdminPanel.types';

function parseEditor(text: string): EditorParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { card: null, error: error instanceof Error ? error.message : String(error) };
  }

  const parsed = CharacterCardSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      card: null,
      error: issue
        ? `${issue.path.join('.') || '(корень)'}: ${issue.message}`
        : 'неизвестная ошибка схемы',
    };
  }

  return { card: parsed.data, error: null };
}

export function AdminPanel() {
  const [cards, setCards] = useState<readonly LocalCardSummary[]>([]);
  const [editor, setEditor] = useState(() => JSON.stringify(EMPTY_CARD_TEMPLATE, null, 2));
  const [biography, setBiography] = useState('');
  const [notice, setNotice] = useState<AdminNotice | null>(null);
  const [busy, setBusy] = useState<BusyKind>(null);

  const reload = useCallback(async () => {
    const result = await fetchLocalCards();
    if (result.ok) setCards(result.value.cards);
    else setNotice({ kind: 'error', text: `Не удалось прочитать каталог: ${result.error}` });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const parsed = useMemo(() => parseEditor(editor), [editor]);

  const handleNew = useCallback(() => {
    setEditor(JSON.stringify(EMPTY_CARD_TEMPLATE, null, 2));
    setNotice(null);
  }, []);

  const handleEdit = useCallback((card: CharacterCard) => {
    setEditor(JSON.stringify(card, null, 2));
    setNotice(null);
  }, []);

  const handleDelete = useCallback(
    async (slug: string) => {
      if (
        typeof window !== 'undefined' &&
        !window.confirm(`Удалить локальную карточку «${slug}»?`)
      ) {
        return;
      }

      setBusy('delete');
      const result = await deleteCard(slug);
      setBusy(null);

      if (result.ok) {
        setNotice({ kind: 'ok', text: `Карточка ${result.value.deleted} удалена.` });
        await reload();
      } else {
        setNotice({ kind: 'error', text: result.error });
      }
    },
    [reload],
  );

  const handleDraft = useCallback(async () => {
    setBusy('draft');
    setNotice(null);
    const result = await buildDraft(biography);
    setBusy(null);

    if (!result.ok) {
      setNotice({ kind: 'error', text: `Черновик не собран: ${result.error}` });
      return;
    }

    const draft = result.value;
    if (typeof draft !== 'object' || draft === null) {
      setNotice({ kind: 'error', text: 'Модель вернула не объект' });
      return;
    }

    setEditor(JSON.stringify(withDraftDefaults(draft as Record<string, unknown>), null, 2));
    setNotice({
      kind: 'ok',
      text: 'Черновик собран. Проверьте факты, оформление и права, затем сохраните.',
    });
  }, [biography]);

  const handleSave = useCallback(async () => {
    if (!parsed.card) {
      setNotice({ kind: 'error', text: `Карточка некорректна: ${parsed.error ?? ''}` });
      return;
    }

    setBusy('save');
    const result = await saveCard(parsed.card);
    setBusy(null);

    if (result.ok) {
      setNotice({ kind: 'ok', text: `Сохранено в ${result.value.file}. Персонаж уже в каталоге.` });
      await reload();
    } else {
      setNotice({ kind: 'error', text: result.error, issues: result.issues });
    }
  }, [parsed, reload]);

  return (
    <div className={styles.layout}>
      <div className={styles.column}>
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>Локальные карточки</h2>
          <p className={styles.hint}>
            Лежат в <code>apps/web/data/characters</code> и перекрывают базовые карточки с тем же
            slug. Базовые карточки из репозитория отсюда не удаляются.
          </p>

          {cards.length === 0 ? (
            <p className={styles.empty}>Пока пусто: создайте первую карточку справа.</p>
          ) : (
            <div className={styles.list}>
              {cards.map((item) => (
                <div key={item.slug} className={styles.listRow}>
                  <span className={styles.listName}>
                    {item.name}
                    <span className={styles.listSlug}>{item.slug}</span>
                  </span>
                  <span className={styles.listActions}>
                    <Button size="sm" variant="quiet" onClick={() => handleEdit(item.card)}>
                      править
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy !== null}
                      onClick={() => void handleDelete(item.slug)}
                    >
                      удалить
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          )}

          <Button size="sm" onClick={handleNew}>
            Новая пустая карточка
          </Button>
        </section>

        <section className={styles.block}>
          <h2 className={styles.blockTitle}>Черновик из биографии</h2>
          <p className={styles.hint}>
            Вставьте биографический текст — локальная модель соберёт из него факты, характер и
            образцы речи. Черновик попадёт в редактор справа; факты обязательно проверьте.
          </p>
          <textarea
            className={styles.area}
            value={biography}
            placeholder="Текст биографии: годы, дела, черты характера, цитаты…"
            onChange={(event) => setBiography(event.target.value)}
          />
          <Button
            variant="primary"
            disabled={busy !== null || biography.trim().length < 40}
            onClick={() => void handleDraft()}
          >
            {busy === 'draft' ? 'Модель читает биографию…' : 'Собрать черновик'}
          </Button>
        </section>
      </div>

      <div className={styles.column}>
        {notice ? (
          <div
            className={cx(
              styles.notice,
              notice.kind === 'ok' ? styles.noticeOk : styles.noticeError,
            )}
          >
            {notice.text}
            {notice.issues && notice.issues.length > 0 ? (
              <ul className={styles.issues}>
                {notice.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <section className={styles.block}>
          <h2 className={styles.blockTitle}>Редактор карточки</h2>
          <p className={styles.hint}>
            {parsed.card
              ? 'Карточка корректна — предпросмотр ниже обновляется на каждое изменение.'
              : `Ошибка схемы: ${parsed.error ?? ''}`}
          </p>
          <textarea
            className={cx(styles.area, styles.editor)}
            value={editor}
            spellCheck={false}
            onChange={(event) => setEditor(event.target.value)}
          />
          <div className={styles.row}>
            <Button
              variant="primary"
              disabled={busy !== null || !parsed.card}
              onClick={() => void handleSave()}
            >
              {busy === 'save' ? 'Сохраняю…' : 'Сохранить в каталог'}
            </Button>
            <span className={styles.hint}>
              Сохранение пишет файл на диск: персонаж появится на главной без пересборки.
            </span>
          </div>
        </section>

        {parsed.card ? (
          <section className={styles.block}>
            <h2 className={styles.blockTitle}>Предпросмотр портрета</h2>
            <div className={styles.preview}>
              <TalkingAvatar
                className={styles.previewAvatar}
                appearance={parsed.card.appearance}
                size="md"
                label={`Предпросмотр портрета: ${parsed.card.name}`}
              />
              <div className={styles.previewMeta}>
                <span className={styles.previewName}>{parsed.card.name}</span>
                <span className={styles.previewLine}>{parsed.card.title}</span>
                <span className={styles.previewLine}>{parsed.card.yearsLabel}</span>
                <span className={styles.previewLine}>{parsed.card.tagline}</span>
                <span className={styles.previewLine}>
                  фактов: {parsed.card.facts.length} · реплик речи: {parsed.card.quotes.length}
                </span>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
