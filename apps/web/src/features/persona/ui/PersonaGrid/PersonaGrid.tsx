'use client';

import { useMemo, useState } from 'react';
import { PersonaTile } from '@/entities/persona/ui/PersonaTile/PersonaTile';
import styles from './PersonaGrid.module.css';
import type { PersonaGridProps } from './PersonaGrid.types';

export function PersonaGrid({ personas }: PersonaGridProps) {
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return personas;

    return personas.filter((persona) =>
      [persona.name, persona.occupation, persona.city, persona.tagline, ...persona.interests]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [personas, query]);

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <input
          className={styles.search}
          type="search"
          value={query}
          placeholder="Поиск по имени, занятию или городу…"
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Поиск персонажа"
        />
        <span className={styles.count}>показано {visible.length}</span>
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>
          Никого не нашлось. Попробуйте другой запрос — или положите новую карточку в
          apps/web/data/personas.
        </p>
      ) : (
        <div className={styles.grid}>
          {visible.map((persona) => (
            <PersonaTile key={persona.slug} persona={persona} />
          ))}
        </div>
      )}
    </div>
  );
}
