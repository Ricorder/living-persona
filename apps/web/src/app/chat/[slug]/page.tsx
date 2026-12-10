import { getCharacter } from '@lp/characters';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ChatPanel } from '@/features/chat/ui/ChatPanel/ChatPanel';
import styles from './page.module.css';

interface ChatPageProps {
  params: Promise<{ slug: string }>;
}

// И params, и чтение каталога — динамические API: при cacheComponents их нельзя
// трогать вне Suspense, иначе маршрут не пререндерится. Карточку можно добавить
// или изменить админкой без пересборки, поэтому всё читается на запрос.
async function ChatSection({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await connection();

  const character = await getCharacter(slug);
  if (!character) notFound();

  return <ChatPanel character={character} />;
}

export default function ChatPage({ params }: ChatPageProps) {
  return (
    <Suspense fallback={<div className={styles.fallback}>Портрет готовится к беседе…</div>}>
      <ChatSection params={params} />
    </Suspense>
  );
}
