import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { parseWavLayout } from '../src/shared/lib/wav';

interface WavOptions {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataBytes: number;
  fillerBytes: number;
}

function buildWav({
  sampleRate,
  channels,
  bitsPerSample,
  dataBytes,
  fillerBytes,
}: WavOptions): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;

  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(sampleRate, 4);
  fmt.writeUInt32LE(byteRate, 8);
  fmt.writeUInt16LE(blockAlign, 12);
  fmt.writeUInt16LE(bitsPerSample, 14);

  const chunks: Buffer[] = [Buffer.from('WAVE'), chunk('fmt ', fmt)];

  // Реальный macOS-конвейер вставляет сюда выравнивающий чанк FLLR,
  // из-за чего data оказывается не на 44-м байте.
  if (fillerBytes > 0) {
    chunks.push(chunk('FLLR', Buffer.alloc(fillerBytes)));
  }

  chunks.push(chunk('data', Buffer.alloc(dataBytes)));

  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(8);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length, 4);

  return Buffer.concat([header, body]);
}

function chunk(id: string, payload: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'ascii');
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload]);
}

describe('parseWavLayout', () => {
  it('разбирает WAV без выравнивающего чанка', () => {
    const wav = buildWav({
      sampleRate: 22050,
      channels: 1,
      bitsPerSample: 16,
      dataBytes: 44100,
      fillerBytes: 0,
    });
    const layout = parseWavLayout(wav);

    expect(layout.sampleRate).toBe(22050);
    expect(layout.channels).toBe(1);
    expect(layout.bitsPerSample).toBe(16);
    expect(layout.dataLength).toBe(44100);
    expect(layout.durationMs).toBe(1000);
  });

  it('находит data после чанка FLLR, а не по фиксированному смещению 44', () => {
    const wav = buildWav({
      sampleRate: 22050,
      channels: 1,
      bitsPerSample: 16,
      dataBytes: 44100,
      fillerBytes: 2048,
    });
    const layout = parseWavLayout(wav);

    // Наивный парсер вернул бы 44 и мусорную длительность.
    // 12 (RIFF+размер+WAVE) + 8+16 (fmt) + 8+2048 (FLLR) + 8 (заголовок data) = 2100
    expect(layout.dataOffset).not.toBe(44);
    expect(layout.dataOffset).toBe(2100);
    expect(layout.dataLength).toBe(44100);
    expect(layout.durationMs).toBe(1000);
  });

  it('считает длительность стерео с другой частотой', () => {
    const wav = buildWav({
      sampleRate: 44100,
      channels: 2,
      bitsPerSample: 16,
      dataBytes: 176400,
      fillerBytes: 0,
    });
    const layout = parseWavLayout(wav);

    expect(layout.byteRate).toBe(176400);
    expect(layout.durationMs).toBe(1000);
  });

  it('отклоняет файл без сигнатуры RIFF/WAVE', () => {
    expect(() => parseWavLayout(Buffer.alloc(64))).toThrow(/RIFF/);
  });

  it('отклоняет обрезанный файл', () => {
    expect(() => parseWavLayout(Buffer.from('RIFFxxxxWAVE', 'ascii'))).toThrow();
  });

  it('отклоняет WAV без чанка data', () => {
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0);
    fmt.writeUInt16LE(1, 2);
    fmt.writeUInt32LE(22050, 4);
    fmt.writeUInt32LE(44100, 8);
    fmt.writeUInt16LE(2, 12);
    fmt.writeUInt16LE(16, 14);

    const body = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', fmt)]);
    const header = Buffer.alloc(8);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(body.length, 4);

    expect(() => parseWavLayout(Buffer.concat([header, body]))).toThrow(/data/);
  });
});
