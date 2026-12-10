export interface WavLayout {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  byteRate: number;
  dataOffset: number;
  dataLength: number;
  durationMs: number;
}

function readAscii(buffer: Buffer, offset: number, length: number): string {
  return buffer.toString('ascii', offset, offset + length);
}

export function parseWavLayout(buffer: Buffer): WavLayout {
  if (buffer.length < 12) {
    throw new Error('Файл слишком короткий, чтобы быть WAV');
  }
  if (readAscii(buffer, 0, 4) !== 'RIFF' || readAscii(buffer, 8, 4) !== 'WAVE') {
    throw new Error('Файл не является RIFF/WAVE');
  }

  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let byteRate = 0;
  let dataOffset = -1;
  let dataLength = 0;

  // Чанки идут в произвольном порядке и могут включать выравнивающий FLLR/LIST,
  // поэтому сканируем список, а не читаем фиксированные смещения.
  while (offset + 8 <= buffer.length) {
    const id = readAscii(buffer, offset, 4);
    const size = buffer.readUInt32LE(offset + 4);
    const bodyOffset = offset + 8;

    if (id === 'fmt ' && size >= 16) {
      channels = buffer.readUInt16LE(bodyOffset + 2);
      sampleRate = buffer.readUInt32LE(bodyOffset + 4);
      byteRate = buffer.readUInt32LE(bodyOffset + 8);
      bitsPerSample = buffer.readUInt16LE(bodyOffset + 14);
    } else if (id === 'data') {
      dataOffset = bodyOffset;
      dataLength = Math.min(size, buffer.length - bodyOffset);
      break;
    }

    // Чанки выравниваются до чётной границы.
    offset = bodyOffset + size + (size % 2);
  }

  if (dataOffset < 0 || sampleRate === 0 || channels === 0) {
    throw new Error('В WAV не найдены чанки fmt и data');
  }

  const effectiveByteRate = byteRate > 0 ? byteRate : (sampleRate * channels * bitsPerSample) / 8;

  return {
    sampleRate,
    channels,
    bitsPerSample,
    byteRate: effectiveByteRate,
    dataOffset,
    dataLength,
    durationMs: Math.round((dataLength / effectiveByteRate) * 1000),
  };
}
