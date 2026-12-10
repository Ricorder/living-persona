import type { MouthShape } from '@lp/contracts';

const SHAPE_BY_CHAR: Record<string, MouthShape> = {
  а: 'A',
  я: 'A',
  э: 'E',
  е: 'E',
  и: 'I',
  й: 'I',
  ы: 'I',
  о: 'O',
  ё: 'O',
  у: 'U',
  ю: 'U',
  м: 'M',
  б: 'M',
  п: 'M',
  в: 'U',
  ф: 'U',
  г: 'E',
  к: 'E',
  х: 'A',
  р: 'E',
  л: 'E',
  д: 'E',
  т: 'E',
  н: 'E',
  з: 'E',
  с: 'I',
  ц: 'I',
  ч: 'I',
  ш: 'U',
  щ: 'U',
  ж: 'U',
  a: 'A',
  e: 'E',
  i: 'I',
  y: 'I',
  o: 'O',
  u: 'U',
  m: 'M',
  b: 'M',
  p: 'M',
  f: 'U',
  v: 'U',
};

const WEIGHT_BY_SHAPE: Record<MouthShape, number> = {
  SIL: 0.35,
  A: 1.5,
  E: 1.2,
  I: 1.1,
  O: 1.4,
  U: 1.2,
  M: 0.85,
};

export function shapeForChar(char: string): MouthShape {
  const lower = char.toLowerCase();
  return SHAPE_BY_CHAR[lower] ?? 'SIL';
}

export function isSpeakable(char: string): boolean {
  return shapeForChar(char) !== 'SIL';
}

export function weightForShape(shape: MouthShape): number {
  return WEIGHT_BY_SHAPE[shape];
}

export function mergeRuns(shapes: MouthShape[]): MouthShape[] {
  const merged: MouthShape[] = [];
  for (const shape of shapes) {
    const last = merged[merged.length - 1];
    if (last === shape && shape === 'SIL') continue;
    merged.push(shape);
  }
  return merged;
}
