'use client';

import Link from 'next/link';
import { TalkingAvatar } from '@/widgets/talking-avatar/TalkingAvatar';
import styles from './CharacterTile.module.css';
import type { CharacterTileProps } from './CharacterTile.types';

export function CharacterTile({ character }: CharacterTileProps) {
  return (
    <Link href={`/chat/${character.slug}`} className={styles.tile}>
      <TalkingAvatar
        className={styles.portrait}
        appearance={character.appearance}
        size="sm"
        label={`Портрет: ${character.name}`}
      />

      <div className={styles.body}>
        <h2 className={styles.name}>{character.name}</h2>
        <p className={styles.title}>{character.title}</p>
        <p className={styles.years}>{character.yearsLabel}</p>
        <p className={styles.tagline}>{character.tagline}</p>
      </div>

      <div className={styles.footer}>
        <span className={styles.kind}>
          {character.kind === 'historical' ? 'историческое лицо' : 'собственный образ'}
        </span>
        <span className={styles.cta}>начать беседу →</span>
      </div>
    </Link>
  );
}
