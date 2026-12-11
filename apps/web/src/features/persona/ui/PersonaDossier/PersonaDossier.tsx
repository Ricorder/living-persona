'use client';

import type { ReactNode } from 'react';
import styles from './PersonaDossier.module.css';
import type { PersonaDossierProps } from './PersonaDossier.types';

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className={styles.section}>
      <h3 className={styles.heading}>{heading}</h3>
      {children}
    </div>
  );
}

/**
 * Досье персонажа. Здесь живут те сведения, которых намеренно нет в устойчивом
 * промпте: привычки, распорядок, интересы, симпатии и подробности о друзьях.
 * В промпт они попадают через подбор по вопросу, а пользователю показаны целиком —
 * иначе получилось бы, что часть персонажа от него спрятана.
 */
export function PersonaDossier({ persona }: PersonaDossierProps) {
  return (
    <details className={styles.dossier}>
      <summary className={styles.summary}>Досье персонажа</summary>

      <div className={styles.body}>
        <Section heading="Биография">
          {persona.biography.split('\n\n').map((paragraph) => (
            <p key={paragraph.slice(0, 24)} className={styles.text}>
              {paragraph}
            </p>
          ))}
        </Section>

        <Section heading="Привычки">
          <ul className={styles.list}>
            {persona.habits.map((habit) => (
              <li key={habit}>{habit}</li>
            ))}
          </ul>
        </Section>

        <Section heading="Обычный день">
          <ul className={styles.list}>
            {persona.routine.map((item) => (
              <li key={item.when}>
                {item.when} — {item.what}
              </li>
            ))}
          </ul>
        </Section>

        <Section heading="Интересы">
          <ul className={styles.list}>
            {persona.interests.map((interest) => (
              <li key={interest}>{interest}</li>
            ))}
          </ul>
        </Section>

        <Section heading="Любит и не любит">
          <ul className={styles.list}>
            {persona.likes.map((item) => (
              <li key={item}>+ {item}</li>
            ))}
            {persona.dislikes.map((item) => (
              <li key={item}>− {item}</li>
            ))}
          </ul>
        </Section>

        <Section heading="Люди рядом">
          {persona.friends.map((friend) => (
            <div key={friend.slug} className={styles.friend}>
              <span className={styles.friendName}>
                {friend.name}, {friend.age}
              </span>
              <span className={styles.friendRole}>
                {friend.relation} · знакомы с {friend.since}
              </span>
              <span className={styles.text}>{friend.portrait}</span>
              <span className={styles.text}>{friend.thread}</span>
            </div>
          ))}
        </Section>

        <Section heading="Незакрытые истории">
          <ul className={styles.list}>
            {persona.storySeeds.map((story) => (
              <li key={story.slug}>
                {story.title} — {story.premise}
              </li>
            ))}
          </ul>
        </Section>

        <p className={styles.disclaimer}>{persona.disclaimer}</p>
      </div>
    </details>
  );
}
