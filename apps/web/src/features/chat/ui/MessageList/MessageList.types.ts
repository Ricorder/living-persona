import type { ChatMessage } from '@lp/contracts';

export interface MessageListProps {
  messages: readonly ChatMessage[];
  characterName: string;
  streaming: boolean;
}
