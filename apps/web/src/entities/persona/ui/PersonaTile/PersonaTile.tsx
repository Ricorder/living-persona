'use client';

import Link from 'next/link';
import { TalkingAvatar } from '@/widgets/talking-avatar/TalkingAvatar';
import styles from './PersonaTile.module.css';
import type { PersonaTileProps } from './PersonaTile.types';

export function PersonaTile({ persona }: PersonaTileProps) {
  return (
    <Link href={`/chat/${persona.slug}`} className={styles.tile}>
      <TalkingAvatar
        className={styles.portrait}
        appearance={persona.appearance}
        size="sm"
        label={`Портрет: ${persona.name}`}
      />

      <div className={styles.body}>
        <h2 className={styles.name}>{persona.name}</h2>
        <p className={styles.title}>{persona.occupation}</p>
        <p className={styles.years}>
          {persona.age} лет · {persona.city}
        </p>
        <p className={styles.tagline}>{persona.tagline}</p>
      </div>

      <div className={styles.footer}>
        <span className={styles.kind}>вымышленный персонаж</span>
        <span className={styles.cta}>начать беседу →</span>
      </div>
    </Link>
  );
}
