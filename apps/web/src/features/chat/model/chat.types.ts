import type { CharacterCard, ChatMessage } from '@lp/contracts';

export type ChatStatus = 'idle' | 'streaming' | 'error';

export interface CharacterChatState {
  messages: ChatMessage[];
  status: ChatStatus;
  error: string | null;
}

export interface CharacterChat extends CharacterChatState {
  send: (text: string) => Promise<string>;
  interrupt: () => void;
  clear: () => void;
}

export interface UseCharacterChatOptions {
  character: CharacterCard;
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
