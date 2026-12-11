import type { PersonaCard } from '@lp/contracts';
import { loadPersonas } from './catalog';

export async function listPersonas(): Promise<readonly PersonaCard[]> {
  return loadPersonas();
}

export async function getPersona(slug: string): Promise<PersonaCard | undefined> {
  const cards = await loadPersonas();
  return cards.find((card) => card.slug === slug);
}

export async function requirePersona(slug: string): Promise<PersonaCard> {
  const card = await getPersona(slug);
  if (!card) throw new Error(`Персонаж не найден: ${slug}`);
  return card;
}

export async function searchPersonas(query: string): Promise<readonly PersonaCard[]> {
  const cards = await loadPersonas();
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return cards;

  return cards.filter((card) => {
    const haystack = [
      card.name,
      card.occupation,
      card.city,
      card.tagline,
      card.biography,
      ...card.interests,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}
