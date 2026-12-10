import { type ChatStreamEvent, ChatStreamEventSchema } from '@lp/contracts';

export async function* readChatStream(response: Response): AsyncGenerator<ChatStreamEvent> {
  if (!response.body) {
    throw new Error('Сервер вернул пустое тело ответа');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const dataLine = frame.split('\n').find((line) => line.startsWith('data:'));
        if (!dataLine) continue;

        const payload = dataLine.slice(5).trim();
        if (payload.length === 0) continue;

        let raw: unknown;
        try {
          raw = JSON.parse(payload);
        } catch {
          continue;
        }

        const parsed = ChatStreamEventSchema.safeParse(raw);
        if (parsed.success) yield parsed.data;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
