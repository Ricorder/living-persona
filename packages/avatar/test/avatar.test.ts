import { describe, expect, it } from 'vitest';
import { blendFrame, clamp01, clampRange, createIdleFrame, lerp } from '../src/frame';
import { buildCuesFromText } from '../src/text-cues';
import { shapeForChar } from '../src/visemes';

describe('shapeForChar', () => {
  it('сопоставляет русским гласным нужную артикуляцию', () => {
    expect(shapeForChar('а')).toBe('A');
    expect(shapeForChar('о')).toBe('O');
    expect(shapeForChar('у')).toBe('U');
    expect(shapeForChar('и')).toBe('I');
    expect(shapeForChar('е')).toBe('E');
  });

  it('губные согласные дают сомкнутый рот', () => {
    expect(shapeForChar('м')).toBe('M');
    expect(shapeForChar('б')).toBe('M');
    expect(shapeForChar('п')).toBe('M');
  });

  it('пробел и пунктуация — пауза', () => {
    expect(shapeForChar(' ')).toBe('SIL');
    expect(shapeForChar('.')).toBe('SIL');
    expect(shapeForChar('—')).toBe('SIL');
  });

  it('регистр не важен', () => {
    expect(shapeForChar('А')).toBe('A');
    expect(shapeForChar('О')).toBe('O');
  });
});

describe('buildCuesFromText', () => {
  it('возвращает пустой список для пустого текста', () => {
    expect(buildCuesFromText('', 1000)).toEqual([]);
  });

  it('из одной пунктуации делает паузу, а не артикуляцию', () => {
    const cues = buildCuesFromText('... — …', 1000);
    expect(cues.length).toBeGreaterThan(0);
    expect(cues.every((cue) => cue.shape === 'SIL')).toBe(true);
  });

  it('возвращает пустой список при нулевой длительности', () => {
    expect(buildCuesFromText('привет', 0)).toEqual([]);
  });

  it('покрывает всю длительность и не выходит за неё', () => {
    const text = 'Здравствуй, сударь. Корабль готов к отплытию.';
    const duration = 4530;
    const cues = buildCuesFromText(text, duration);

    expect(cues.length).toBeGreaterThan(0);
    expect(cues[0]?.startMs).toBe(0);
    for (const cue of cues) {
      expect(cue.endMs).toBeGreaterThan(cue.startMs);
      expect(cue.endMs).toBeLessThanOrEqual(duration);
    }
  });

  it('метки идут строго по возрастанию без промежутков', () => {
    const cues = buildCuesFromText('мама мыла раму', 2000);
    for (let i = 1; i < cues.length; i += 1) {
      const previous = cues[i - 1];
      const current = cues[i];
      if (!previous || !current) continue;
      expect(current.startMs).toBeCloseTo(previous.endMs, 6);
    }
  });

  it('длинный текст даёт больше меток, чем короткий', () => {
    const short = buildCuesFromText('да', 1000);
    const long = buildCuesFromText('разумеется, сударь, я отвечу вам', 1000);
    expect(long.length).toBeGreaterThan(short.length);
  });
});

describe('арифметика кадра', () => {
  it('clamp01 ограничивает диапазон и не падает на NaN', () => {
    expect(clamp01(-3)).toBe(0);
    expect(clamp01(4)).toBe(1);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(Number.NaN)).toBe(0);
  });

  it('clampRange возвращает нижнюю границу на NaN', () => {
    expect(clampRange(Number.NaN, 2, 9)).toBe(2);
    expect(clampRange(20, 2, 9)).toBe(9);
  });

  it('lerp интерполирует и ограничивает долю', () => {
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(lerp(0, 10, 5)).toBe(10);
    expect(lerp(0, 10, -5)).toBe(0);
  });

  it('blendFrame смешивает только числовые поля и сохраняет остальные', () => {
    const base = createIdleFrame('neutral');
    const blended = blendFrame(base, { mouthOpen: 1, emotion: 'joy' }, 0.5);

    expect(blended.mouthOpen).toBeCloseTo(0.52, 2);
    expect(blended.emotion).toBe('joy');
    expect(blended.speaking).toBe(false);
  });

  it('blendFrame игнорирует отсутствующие поля', () => {
    const base = createIdleFrame('stern');
    const blended = blendFrame(base, {}, 1);
    expect(blended).toEqual(base);
  });
});
