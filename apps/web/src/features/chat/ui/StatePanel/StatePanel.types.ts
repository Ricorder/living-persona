import type { PersonaStateView } from '../../model/chat.types';

export interface StatePanelProps {
  state: PersonaStateView | null;
  onFeedback: (signal: string) => void;
  onReset: (what: 'params' | 'mood' | 'memory' | 'all') => void;
  busy: boolean;
}
