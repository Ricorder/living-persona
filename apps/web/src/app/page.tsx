import { listPersonas } from '@lp/characters';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { PersonaGrid } from '@/features/persona/ui/PersonaGrid/PersonaGrid';
import styles from './page.module.css';

const STEPS: ReadonlyArray<{ number: string; text: string }> = [
  {
    number: 'I',
    text: 'Расскажите что-нибудь о себе: персонаж запоминает важное и возвращается к этому.',
  },
  {
    number: 'II',
    text: 'Он отвечает не только вопросами на вопросы — у него есть свои темы, люди и дела.',
  },
  {
    number: 'III',
    text: 'Спрашивайте про новости его города: лента настоящая, у неё есть источник и ссылка.',
  },
  {
    number: 'IV',
    text: 'Оцените стиль кнопками внизу справа — персонаж подстроится, но характер не поменяет.',
  },
];

// Каталог читается с диска и может измениться без пересборки, поэтому секция
// рендерится на запрос внутри Suspense, а оболочка страницы остаётся статической.
async function CatalogSection() {
  await connection();
  const personas = await listPersonas();
  return <PersonaGrid personas={personas} />;
}

export default function HomePage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>живой собеседник</span>
        <h1 className={styles.title}>Человек, который помнит, скучает и спорит</h1>
        <p className={styles.lede}>
          У него есть город, профессия, друзья и незакрытые истории. Он замечает, как вы себя
          чувствуете, но не притворяется, что знает это наверняка; он может не согласиться и
          сказать, что чего-то не знает. Настроение у него меняется от разговора и от того, что
          случилось у него самого, а между беседами проходит жизнь.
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

      <Suspense fallback={<p className={styles.loading}>Загружаем персонажа…</p>}>
        <CatalogSection />
      </Suspense>

      <footer className={styles.footer}>
        Прототип работает локально: ответы генерирует модель (Ollama на вашем компьютере или в
        контейнере), речь синтезирует система, переписка хранится в файле SQLite. Личные истории
        персонажа вымышлены; настоящие только новости из внешних лент — они помечены отдельно и
        имеют ссылку на источник.
      </footer>
    </main>
  );
}
