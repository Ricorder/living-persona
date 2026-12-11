import type { ChatMessage, ChatRole, MessageKind } from '@lp/contracts';

export interface StoredMessageRow {
  id: number | string;
  role: string;
  content: string;
  created_at: string | Date;
  kind?: string | null;
  meta?: string | null;
  session_id?: number | null;
}

const KINDS: readonly string[] = ['text', 'story', 'news', 'note'];

function parseMeta(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function toChatMessage(row: StoredMessageRow): ChatMessage | null {
  if (row.role !== 'user' && row.role !== 'character') return null;
  if (typeof row.content !== 'string' || row.content.length === 0) return null;

  const createdAt =
    row.created_at instanceof Date ? row.created_at.getTime() : Date.parse(String(row.created_at));
  if (Number.isNaN(createdAt)) return null;

  return {
    id: `db-${String(row.id)}`,
    role: row.role as ChatRole,
    kind: (row.kind && KINDS.includes(row.kind) ? row.kind : 'text') as MessageKind,
    content: row.content,
    createdAt,
    meta: parseMeta(row.meta),
  };
}

export function toChatMessages(rows: readonly StoredMessageRow[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const row of rows) {
    const message = toChatMessage(row);
    if (message) messages.push(message);
  }
  return messages;
}
