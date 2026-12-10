import type { CharacterCard } from '@lp/contracts';
import { loadCharacters } from './catalog';

export async function listCharacters(): Promise<readonly CharacterCard[]> {
  return loadCharacters();
}

export async function getCharacter(slug: string): Promise<CharacterCard | undefined> {
  const cards = await loadCharacters();
  return cards.find((card) => card.slug === slug);
}

export async function requireCharacter(slug: string): Promise<CharacterCard> {
  const card = await getCharacter(slug);
  if (!card) {
    throw new Error(`Персонаж не найден: ${slug}`);
  }
  return card;
}

export async function searchCharacters(query: string): Promise<readonly CharacterCard[]> {
  const cards = await loadCharacters();
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return cards;

  return cards.filter((card) => {
    const haystack = [card.name, card.title, card.tagline, card.yearsLabel, card.persona]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}
