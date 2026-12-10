import type { CharacterCard } from '@lp/contracts';

export type KindFilter = 'all' | 'historical' | 'archetype';

export interface CharacterGridProps {
  characters: readonly CharacterCard[];
}
