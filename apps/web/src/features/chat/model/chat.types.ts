import type { ChatMessage, PersonaCard } from '@lp/contracts';

export type ChatStatus = 'idle' | 'streaming' | 'error';

export interface MoodView {
  label: string;
  valence: number;
  arousal: number;
  cause: string;
  emotion: 'neutral' | 'joy' | 'thought' | 'surprise' | 'stern' | 'sorrow';
}

export interface ParamsView {
  initiative: number;
  verbosity: number;
  warmth: number;
  topicWeights: Record<string, number>;
}

export interface NewsView {
  id: string;
  title: string;
  url: string;
  source: string;
  origin: 'remote' | 'cache' | 'fixture';
  publishedLabel: string;
}

export interface PersonaStateView {
  mood: MoodView | null;
  moodEvents: Array<{
    title: string;
    kind: string;
    source: string;
    delta: number;
    before: number;
    after: number;
    detail: string;
    at: string;
  }>;
  params: ParamsView;
  adaptation: Array<{
    signal: string;
    field: string;
    before: number;
    after: number;
    detail: string;
  }>;
  stories: Array<{
    slug: string;
    title: string;
    stage: string;
    detail: string;
    turnsSinceProgress: number;
  }>;
  memory: { facts: number };
  news: { reason: string; lastError: string | null; items: NewsView[] };
  session: { id: number | null; hoursAway: number };
}

export interface CharacterChat {
  messages: ChatMessage[];
  status: ChatStatus;
  error: string | null;
  mood: MoodView | null;
  state: PersonaStateView | null;
  lastSignals: string[];
  send: (text: string) => Promise<string>;
  interrupt: () => void;
  clear: () => void;
  sendFeedback: (signal: string) => Promise<void>;
  reset: (what: 'params' | 'mood' | 'memory' | 'transcript' | 'all') => Promise<void>;
  refreshState: () => Promise<void>;
}

export interface UsePersonaChatOptions {
  persona: PersonaCard;
}

export interface SpeechPlaybackState {
  speaking: boolean;
  preparing: boolean;
  error: string | null;
}

// 'cues' — рот движется по меткам артикуляции из синтеза, усиленным громкостью;
// 'amplitude' — запасной режим только по громкости, если меток нет.
export type LipSyncMode = 'cues' | 'amplitude' | null;

export interface SystemHealthState {
  checked: boolean;
  llmOk: boolean;
  ttsOk: boolean;
  detail: string;
}
