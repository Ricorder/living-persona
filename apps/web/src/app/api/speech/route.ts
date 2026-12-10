import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { buildCuesFromText } from '@lp/avatar';
import {
  MAX_SPEECH_CHARS,
  SPEECH_HEADER,
  SpeechRequestSchema,
  type SpeechResult,
} from '@lp/contracts';
import { getServerEnv } from '@/shared/config/env';
import { parseWavLayout } from '@/shared/lib/wav';

const execFileAsync = promisify(execFile);
const VOICE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$/;
const SUBPROCESS_TIMEOUT_MS = 90_000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function prepareText(raw: string): string {
  // Квадратные скобки убираем целиком: в `say` конструкция [[...]] — это команда
  // синтеза, и пользовательский текст не должен её содержать.
  return raw
    .replace(/[[\]]/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateAtSentence(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;

  const slice = text.slice(0, maxChars);
  const cut = Math.max(
    slice.lastIndexOf('.'),
    slice.lastIndexOf('!'),
    slice.lastIndexOf('?'),
    slice.lastIndexOf(';'),
  );

  return cut > Math.floor(maxChars * 0.5) ? slice.slice(0, cut + 1).trim() : `${slice.trim()}…`;
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(400, { error: 'Тело запроса не является корректным JSON' });
  }

  const parsed = SpeechRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json(400, {
      error: `Некорректный запрос: ${issue ? `${issue.path.join('.')}: ${issue.message}` : 'неизвестная ошибка'}`,
    });
  }

  const env = getServerEnv();
  const text = truncateAtSentence(prepareText(parsed.data.text), MAX_SPEECH_CHARS);

  if (text.length === 0) {
    return json(400, { error: 'После очистки текста не осталось — озвучивать нечего' });
  }

  const voice = parsed.data.voice.trim() || env.TTS_FALLBACK_VOICE;
  if (!VOICE_PATTERN.test(voice)) {
    return json(400, { error: `Недопустимое имя голоса: ${parsed.data.voice}` });
  }

  const rate = Math.round(parsed.data.rate);
  const pitch = Math.round(parsed.data.pitch);
  const directory = await mkdtemp(path.join(tmpdir(), 'hf-tts-'));

  try {
    const inputPath = path.join(directory, 'input.txt');
    const aiffPath = path.join(directory, 'speech.aiff');
    const wavPath = path.join(directory, 'speech.wav');

    await writeFile(inputPath, `[[pbas ${pitch}]]\n${text}`, 'utf8');

    await execFileAsync(
      env.TTS_SAY_BIN,
      ['-v', voice, '-r', String(rate), '-f', inputPath, '-o', aiffPath],
      { timeout: SUBPROCESS_TIMEOUT_MS },
    );

    await execFileAsync(
      env.TTS_AFCONVERT_BIN,
      ['-f', 'WAVE', '-d', `LEI16@${env.TTS_SAMPLE_RATE}`, '-c', '1', aiffPath, wavPath],
      { timeout: SUBPROCESS_TIMEOUT_MS },
    );

    const wav = await readFile(wavPath);
    const layout = parseWavLayout(wav);
    const result: SpeechResult = {
      durationMs: layout.durationMs,
      sampleRate: layout.sampleRate,
      cues: buildCuesFromText(text, layout.durationMs),
    };

    return new Response(new Uint8Array(wav), {
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'no-store',
        [SPEECH_HEADER]: encodeURIComponent(JSON.stringify(result)),
      },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return json(502, {
      error: `Не удалось синтезировать речь локально: ${reason}`,
      hint: 'Проверьте, что /usr/bin/say и /usr/bin/afconvert доступны и голос установлен: say -v "?"',
    });
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
