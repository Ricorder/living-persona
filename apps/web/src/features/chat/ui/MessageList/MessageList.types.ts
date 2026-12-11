import type { ChatMessage } from '@lp/contracts';

export interface MessageListProps {
  messages: readonly ChatMessage[];
  personaName: string;
  streaming: boolean;
}
