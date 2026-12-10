'use client';

import { useMemo, useState } from 'react';
import { CharacterTile } from '@/entities/character/ui/CharacterTile/CharacterTile';
import { Button } from '@/shared/ui/Button/Button';
import styles from './CharacterGrid.module.css';
import type { CharacterGridProps, KindFilter } from './CharacterGrid.types';

const FILTERS: ReadonlyArray<{ value: KindFilter; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'historical', label: 'Исторические' },
  { value: 'archetype', label: 'Образы' },
];

export function CharacterGrid({ characters }: CharacterGridProps) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return characters.filter((character) => {
      if (kind !== 'all' && character.kind !== kind) return false;
      if (needle.length === 0) return true;
      return [character.name, character.title, character.tagline, character.yearsLabel]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [characters, kind, query]);

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <input
          className={styles.search}
          type="search"
          value={query}
          placeholder="Поиск по имени, эпохе или занятию…"
          onChange={(event) => setQuery(event.target.value)}
        />

        <div className={styles.filters}>
          {FILTERS.map((filter) => (
            <Button
              key={filter.value}
              size="sm"
              variant="quiet"
              active={kind === filter.value}
              onClick={() => setKind(filter.value)}
            >
              {filter.label}
            </Button>
          ))}
        </div>

        <span className={styles.count}>показано {visible.length}</span>
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>
          Никого не нашлось. Попробуйте другой запрос — или добавьте персонажа в каталог.
        </p>
      ) : (
        <div className={styles.grid}>
          {visible.map((character) => (
            <CharacterTile key={character.slug} character={character} />
          ))}
        </div>
      )}
    </div>
  );
}
