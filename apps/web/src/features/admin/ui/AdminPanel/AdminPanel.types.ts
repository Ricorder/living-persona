import type { CharacterCard } from '@lp/contracts';

export interface AdminNotice {
  kind: 'ok' | 'error';
  text: string;
  issues?: readonly string[];
}

export interface EditorParseResult {
  card: CharacterCard | null;
  error: string | null;
}

export type BusyKind = 'draft' | 'save' | 'delete' | null;
