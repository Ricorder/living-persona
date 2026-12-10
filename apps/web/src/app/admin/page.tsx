import Link from 'next/link';
import { AdminPanel } from '@/features/admin/ui/AdminPanel/AdminPanel';
import styles from './page.module.css';

export default function AdminPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Конструктор персонажей</h1>
        <Link href="/" className={styles.back}>
          ← к каталогу
        </Link>
      </header>

      <p className={styles.lede}>
        Карточка — это характер, манера речи, корпус фактов и описание внешности для процедурного
        портрета. Всё проверяется схемой при сохранении, поэтому сломать каталог не получится:
        некорректная карточка просто не запишется.
      </p>

      <AdminPanel />
    </main>
  );
}
