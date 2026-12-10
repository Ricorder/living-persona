import { listCharacters } from '@lp/characters';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { CharacterGrid } from '@/features/catalog/ui/CharacterGrid/CharacterGrid';
import styles from './page.module.css';

const STEPS: ReadonlyArray<{ number: string; text: string }> = [
  {
    number: 'I',
    text: 'Выберите персонажа из каталога — у каждого свой характер, голос и портрет.',
  },
  { number: 'II', text: 'Напишите вопрос или нажмите микрофон и скажите вслух.' },
  {
    number: 'III',
    text: 'Персонаж ответит голосом, а его портрет будет двигать губами в такт речи.',
  },
];

// Каталог читается с диска и может измениться админкой без пересборки, поэтому
// секция рендерится на запрос внутри Suspense, а оболочка страницы остаётся статической.
async function CatalogSection() {
  await connection();
  const characters = await listCharacters();
  return <CharacterGrid characters={characters} />;
}

export default function HomePage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>устная история</span>
        <h1 className={styles.title}>Поговорите с теми, кого давно нет</h1>
        <p className={styles.lede}>
          Исторические личности отвечают на ваши вопросы письменно и вслух — так, как отвечали бы
          сами: своим языком, своими взглядами и только тем, что знали при жизни. Портрет рядом
          говорит вместе с ними.
        </p>
      </header>

      <ol className={styles.howto}>
        {STEPS.map((step) => (
          <li key={step.number} className={styles.step}>
            <span className={styles.stepNumber}>{step.number}</span>
            <br />
            {step.text}
          </li>
        ))}
      </ol>

      <Suspense fallback={<p className={styles.loading}>Загружаем каталог персонажей…</p>}>
        <CatalogSection />
      </Suspense>

      <footer className={styles.footer}>
        Прототип работает полностью на вашем компьютере: ответы генерирует локальная модель Ollama,
        речь синтезирует системный синтезатор macOS. Ни текст, ни аудио никуда не отправляются.
        Портреты строятся процедурно по описанию черт, поэтому чужие фотографии и картины не
        используются.{' '}
        <Link href="/admin" className={styles.footerLink}>
          Конструктор персонажей
        </Link>
      </footer>
    </main>
  );
}
