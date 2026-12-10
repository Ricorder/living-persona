import type { Emotion } from '@lp/contracts';

const JOY_MARKS = ['!', 'рад', 'прекрасн', 'отличн', 'великолеп', 'любезн'];
const THOUGHT_MARKS = ['?', 'полагаю', 'думается', 'сомнева', 'допустим', 'возможно'];
const STERN_MARKS = ['нельзя', 'не должно', 'запреща', 'глупо', 'немедленно', 'повелеваю'];
const SORROW_MARKS = ['печал', 'скорб', 'тяжело', 'горе', 'сожале'];

function countMatches(text: string, marks: readonly string[]): number {
  let count = 0;
  for (const mark of marks) {
    let from = 0;
    while (true) {
      const at = text.indexOf(mark, from);
      if (at < 0) break;
      count += 1;
      from = at + mark.length;
    }
  }
  return count;
}

export function emotionFromText(text: string): Emotion {
  if (text.trim().length === 0) return 'neutral';
  const lower = text.toLowerCase();

  const scores: Array<[Emotion, number]> = [
    ['joy', countMatches(lower, JOY_MARKS)],
    ['thought', countMatches(lower, THOUGHT_MARKS)],
    ['stern', countMatches(lower, STERN_MARKS)],
    ['sorrow', countMatches(lower, SORROW_MARKS)],
  ];

  let best: Emotion = 'neutral';
  let bestScore = 0;
  for (const [emotion, score] of scores) {
    if (score > bestScore) {
      best = emotion;
      bestScore = score;
    }
  }

  return best;
}
