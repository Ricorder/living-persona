import { clamp01 } from '@lp/avatar';
import type {
  AgeLook,
  AvatarAppearance,
  Emotion,
  FaceShape,
  FacialHair,
  Garment,
  HairStyle,
} from '@lp/contracts';

export const VIEW_WIDTH = 320;
export const VIEW_HEIGHT = 400;

export interface FaceGeometry {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  eyeY: number;
  eyeDX: number;
  eyeRX: number;
  eyeRY: number;
  browY: number;
  browDX: number;
  noseBottomY: number;
  mouthY: number;
  mouthHalfWidth: number;
  earY: number;
  neckTopY: number;
  shoulderY: number;
}

const FACE_RATIOS: Record<FaceShape, { rx: number; ry: number }> = {
  oval: { rx: 58, ry: 75 },
  round: { rx: 64, ry: 69 },
  long: { rx: 53, ry: 82 },
  square: { rx: 62, ry: 73 },
};

export function faceGeometry(shape: FaceShape, ageLook: AgeLook): FaceGeometry {
  const ratio = FACE_RATIOS[shape];
  const sag = ageLook === 'old' ? 3 : ageLook === 'middle' ? 1 : 0;
  const rx = ratio.rx;
  const ry = ratio.ry + sag;
  const cy = 176;

  return {
    cx: 160,
    cy,
    rx,
    ry,
    eyeY: cy - ry * 0.1,
    eyeDX: rx * 0.42,
    eyeRX: 12.6,
    eyeRY: 8.2,
    browY: cy - ry * 0.36,
    browDX: rx * 0.44,
    noseBottomY: cy + ry * 0.34,
    mouthY: cy + ry * 0.66,
    mouthHalfWidth: rx * 0.3,
    earY: cy + ry * 0.05,
    neckTopY: cy + ry * 0.82,
    shoulderY: cy + ry * 1.62,
  };
}

export function buildFacePath(g: FaceGeometry): string {
  const { cx, cy, rx, ry } = g;
  return [
    `M ${cx - rx} ${cy - ry * 0.28}`,
    `C ${cx - rx} ${cy - ry * 1.02}, ${cx + rx} ${cy - ry * 1.02}, ${cx + rx} ${cy - ry * 0.28}`,
    `C ${cx + rx} ${cy + ry * 0.46}, ${cx + rx * 0.6} ${cy + ry}, ${cx} ${cy + ry}`,
    `C ${cx - rx * 0.6} ${cy + ry}, ${cx - rx} ${cy + ry * 0.46}, ${cx - rx} ${cy - ry * 0.28}`,
    'Z',
  ].join(' ');
}

export type ShapeRole = 'hair' | 'skin' | 'skinShade' | 'garment' | 'trim' | 'accent' | 'dark';

export interface ShapeSpec {
  d: string;
  role: ShapeRole;
  opacity?: number;
}

export function buildHairShapes(
  style: HairStyle,
  g: FaceGeometry,
): { back: ShapeSpec[]; front: ShapeSpec[] } {
  const { cx, cy, rx, ry } = g;

  switch (style) {
    case 'bald': {
      const side = (sign: number): ShapeSpec => ({
        d: [
          `M ${cx + sign * rx * 0.98} ${cy - ry * 0.1}`,
          `C ${cx + sign * rx * 1.18} ${cy + ry * 0.2}, ${cx + sign * rx * 1.02} ${cy + ry * 0.5}, ${cx + sign * rx * 0.8} ${cy + ry * 0.52}`,
          `C ${cx + sign * rx * 0.94} ${cy + ry * 0.2}, ${cx + sign * rx * 0.92} ${cy}, ${cx + sign * rx * 0.98} ${cy - ry * 0.1}`,
          'Z',
        ].join(' '),
        role: 'hair',
      });
      return { back: [], front: [side(-1), side(1)] };
    }

    case 'short':
      return {
        back: [],
        front: [
          {
            d: [
              `M ${cx - rx * 1.02} ${cy - ry * 0.18}`,
              `C ${cx - rx * 1.06} ${cy - ry * 1.14}, ${cx + rx * 1.06} ${cy - ry * 1.14}, ${cx + rx * 1.02} ${cy - ry * 0.18}`,
              `C ${cx + rx * 0.8} ${cy - ry * 0.66}, ${cx + rx * 0.34} ${cy - ry * 0.8}, ${cx} ${cy - ry * 0.72}`,
              `C ${cx - rx * 0.4} ${cy - ry * 0.8}, ${cx - rx * 0.82} ${cy - ry * 0.62}, ${cx - rx * 1.02} ${cy - ry * 0.18}`,
              'Z',
            ].join(' '),
            role: 'hair',
          },
        ],
      };

    case 'long':
      return {
        back: [
          {
            d: [
              `M ${cx - rx * 1.34} ${cy + ry * 1.5}`,
              `C ${cx - rx * 1.5} ${cy - ry * 0.2}, ${cx - rx * 1.2} ${cy - ry * 1.2}, ${cx} ${cy - ry * 1.2}`,
              `C ${cx + rx * 1.2} ${cy - ry * 1.2}, ${cx + rx * 1.5} ${cy - ry * 0.2}, ${cx + rx * 1.34} ${cy + ry * 1.5}`,
              `C ${cx + rx * 1.1} ${cy + ry * 1.62}, ${cx + rx * 0.92} ${cy + ry * 1.2}, ${cx + rx * 0.98} ${cy + ry * 0.5}`,
              `L ${cx - rx * 0.98} ${cy + ry * 0.5}`,
              `C ${cx - rx * 0.92} ${cy + ry * 1.2}, ${cx - rx * 1.1} ${cy + ry * 1.62}, ${cx - rx * 1.34} ${cy + ry * 1.5}`,
              'Z',
            ].join(' '),
            role: 'hair',
          },
        ],
        front: [
          {
            d: [
              `M ${cx - rx * 1.06} ${cy - ry * 0.1}`,
              `C ${cx - rx * 1.12} ${cy - ry * 1.16}, ${cx + rx * 1.12} ${cy - ry * 1.16}, ${cx + rx * 1.06} ${cy - ry * 0.1}`,
              `C ${cx + rx * 0.86} ${cy - ry * 0.72}, ${cx + rx * 0.2} ${cy - ry * 0.86}, ${cx - rx * 0.24} ${cy - ry * 0.62}`,
              `C ${cx - rx * 0.62} ${cy - ry * 0.44}, ${cx - rx * 0.9} ${cy - ry * 0.34}, ${cx - rx * 1.06} ${cy - ry * 0.1}`,
              'Z',
            ].join(' '),
            role: 'hair',
          },
        ],
      };

    case 'powdered-wig': {
      const curl = (x: number, y: number, r: number): ShapeSpec => ({
        d: `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0 Z`,
        role: 'hair',
      });
      return {
        back: [
          {
            d: [
              `M ${cx - rx * 1.3} ${cy + ry * 0.4}`,
              `C ${cx - rx * 1.5} ${cy - ry * 1.1}, ${cx + rx * 1.5} ${cy - ry * 1.1}, ${cx + rx * 1.3} ${cy + ry * 0.4}`,
              `C ${cx + rx * 1.24} ${cy + ry * 0.9}, ${cx + rx * 1.0} ${cy + ry * 1.0}, ${cx + rx * 0.9} ${cy + ry * 0.7}`,
              `L ${cx - rx * 0.9} ${cy + ry * 0.7}`,
              `C ${cx - rx * 1.0} ${cy + ry * 1.0}, ${cx - rx * 1.24} ${cy + ry * 0.9}, ${cx - rx * 1.3} ${cy + ry * 0.4}`,
              'Z',
            ].join(' '),
            role: 'hair',
          },
        ],
        front: [
          {
            d: [
              `M ${cx - rx * 1.1} ${cy - ry * 0.2}`,
              `C ${cx - rx * 1.14} ${cy - ry * 1.24}, ${cx + rx * 1.14} ${cy - ry * 1.24}, ${cx + rx * 1.1} ${cy - ry * 0.2}`,
              `C ${cx + rx * 0.92} ${cy - ry * 0.74}, ${cx + rx * 0.4} ${cy - ry * 0.9}, ${cx} ${cy - ry * 0.84}`,
              `C ${cx - rx * 0.44} ${cy - ry * 0.9}, ${cx - rx * 0.9} ${cy - ry * 0.72}, ${cx - rx * 1.1} ${cy - ry * 0.2}`,
              'Z',
            ].join(' '),
            role: 'hair',
          },
          curl(cx - rx * 1.2, cy + ry * 0.36, 15),
          curl(cx - rx * 1.14, cy + ry * 0.74, 13),
          curl(cx + rx * 1.2, cy + ry * 0.36, 15),
          curl(cx + rx * 1.14, cy + ry * 0.74, 13),
        ],
      };
    }

    case 'laurel': {
      const leaves: ShapeSpec[] = [];
      const count = 9;
      for (let i = 0; i < count; i += 1) {
        const t = i / (count - 1);
        const angle = Math.PI * (1.08 - t * 1.16);
        const x = cx + Math.cos(angle) * rx * 1.04;
        const y = cy - ry * 0.72 - Math.sin(angle) * ry * 0.2;
        leaves.push({
          d: `M ${x} ${y} c 7 -10 20 -12 26 -4 c -8 8 -20 10 -26 4 Z`,
          role: 'accent',
          opacity: 0.95,
        });
      }
      return { back: [], front: leaves };
    }
  }
}

export interface FacialHairLayers {
  back: ShapeSpec[];
  front: ShapeSpec[];
}

// Борода рисуется ПОД ртом, усы — НАД ним: иначе масса бороды закрывает
// артикуляцию, и говорящий персонаж выглядит немым.
export function buildFacialHairShapes(style: FacialHair, g: FaceGeometry): FacialHairLayers {
  const { cx, cy, rx, ry, mouthY } = g;
  const sideTop = cy + ry * 0.16;
  const beardTop = mouthY + 22;

  const moustache: ShapeSpec = {
    d: [
      `M ${cx - 26} ${mouthY - 15}`,
      `C ${cx - 16} ${mouthY - 22}, ${cx - 4} ${mouthY - 19}, ${cx} ${mouthY - 15}`,
      `C ${cx + 4} ${mouthY - 19}, ${cx + 16} ${mouthY - 22}, ${cx + 26} ${mouthY - 15}`,
      `C ${cx + 18} ${mouthY - 8}, ${cx + 6} ${mouthY - 10}, ${cx} ${mouthY - 11}`,
      `C ${cx - 6} ${mouthY - 10}, ${cx - 18} ${mouthY - 8}, ${cx - 26} ${mouthY - 15}`,
      'Z',
    ].join(' '),
    role: 'hair',
  };

  const beard = (bottom: number, side: number): ShapeSpec => ({
    d: [
      `M ${cx - rx * side} ${sideTop}`,
      `C ${cx - rx * (side - 0.04)} ${cy + ry * 0.72}, ${cx - rx * 0.5} ${bottom}, ${cx} ${bottom}`,
      `C ${cx + rx * 0.5} ${bottom}, ${cx + rx * (side - 0.04)} ${cy + ry * 0.72}, ${cx + rx * side} ${sideTop}`,
      `C ${cx + rx * 0.7} ${cy + ry * 0.5}, ${cx + rx * 0.42} ${beardTop}, ${cx} ${beardTop + 4}`,
      `C ${cx - rx * 0.42} ${beardTop}, ${cx - rx * 0.7} ${cy + ry * 0.5}, ${cx - rx * side} ${sideTop}`,
      'Z',
    ].join(' '),
    role: 'hair',
  });

  switch (style) {
    case 'none':
      return { back: [], front: [] };

    case 'moustache':
      return { back: [], front: [moustache] };

    case 'short-beard':
      return { back: [beard(cy + ry * 1.04, 0.92)], front: [moustache] };

    case 'full-beard':
      return { back: [beard(cy + ry * 1.16, 0.98)], front: [moustache] };

    case 'long-beard':
      return {
        back: [
          {
            d: [
              `M ${cx - rx * 0.98} ${sideTop}`,
              `C ${cx - rx * 1.04} ${cy + ry * 0.7}, ${cx - rx * 0.86} ${cy + ry * 1.06}, ${cx - rx * 0.72} ${cy + ry * 1.4}`,
              `C ${cx - rx * 0.56} ${cy + ry * 1.86}, ${cx - rx * 0.2} ${cy + ry * 2.02}, ${cx} ${cy + ry * 2.02}`,
              `C ${cx + rx * 0.2} ${cy + ry * 2.02}, ${cx + rx * 0.56} ${cy + ry * 1.86}, ${cx + rx * 0.72} ${cy + ry * 1.4}`,
              `C ${cx + rx * 0.86} ${cy + ry * 1.06}, ${cx + rx * 1.04} ${cy + ry * 0.7}, ${cx + rx * 0.98} ${sideTop}`,
              `C ${cx + rx * 0.78} ${cy + ry * 0.52}, ${cx + rx * 0.44} ${beardTop}, ${cx} ${beardTop + 6}`,
              `C ${cx - rx * 0.44} ${beardTop}, ${cx - rx * 0.78} ${cy + ry * 0.52}, ${cx - rx * 0.98} ${sideTop}`,
              'Z',
            ].join(' '),
            role: 'hair',
          },
        ],
        front: [moustache],
      };
  }
}

export function buildGarmentShapes(garment: Garment, g: FaceGeometry): ShapeSpec[] {
  const { cx, rx, shoulderY } = g;
  const bottom = VIEW_HEIGHT + 8;
  const shapes: ShapeSpec[] = [];

  const body = (halfWidth: number, rise: number): string =>
    [
      `M ${cx - halfWidth} ${bottom}`,
      `L ${cx - halfWidth} ${shoulderY + rise}`,
      `C ${cx - halfWidth * 0.72} ${shoulderY - rise * 1.5}, ${cx - rx * 0.72} ${shoulderY - rise * 2.4}, ${cx} ${shoulderY - rise * 2.5}`,
      `C ${cx + rx * 0.72} ${shoulderY - rise * 2.4}, ${cx + halfWidth * 0.72} ${shoulderY - rise * 1.5}, ${cx + halfWidth} ${shoulderY + rise}`,
      `L ${cx + halfWidth} ${bottom}`,
      'Z',
    ].join(' ');

  switch (garment) {
    case 'imperial-robe':
      shapes.push({ d: body(124, 26), role: 'garment' });
      shapes.push({
        d: `M ${cx - 54} ${bottom} L ${cx - 26} ${shoulderY + 4} L ${cx + 26} ${shoulderY + 4} L ${cx + 54} ${bottom} Z`,
        role: 'trim',
        opacity: 0.9,
      });
      shapes.push({
        d: `M ${cx - 96} ${bottom} L ${cx - 44} ${shoulderY + 8} L ${cx - 20} ${shoulderY + 18} L ${cx - 58} ${bottom} Z`,
        role: 'accent',
        opacity: 0.92,
      });
      break;
    case 'military-coat':
      shapes.push({ d: body(116, 22), role: 'garment' });
      shapes.push({
        d: `M ${cx - 40} ${shoulderY + 2} L ${cx - 16} ${bottom} L ${cx + 16} ${bottom} L ${cx + 40} ${shoulderY + 2} Z`,
        role: 'trim',
        opacity: 0.55,
      });
      shapes.push({
        d: `M ${cx - 92} ${shoulderY + 30} L ${cx + 66} ${bottom} L ${cx + 20} ${bottom} L ${cx - 100} ${shoulderY + 54} Z`,
        role: 'accent',
        opacity: 0.95,
      });
      break;
    case 'renaissance-tunic':
      shapes.push({ d: body(120, 20), role: 'garment' });
      shapes.push({
        d: `M ${cx - 52} ${shoulderY - 6} C ${cx - 20} ${shoulderY + 34}, ${cx + 20} ${shoulderY + 34}, ${cx + 52} ${shoulderY - 6} L ${cx + 40} ${shoulderY + 2} C ${cx + 16} ${shoulderY + 30}, ${cx - 16} ${shoulderY + 30}, ${cx - 40} ${shoulderY + 2} Z`,
        role: 'trim',
        opacity: 0.85,
      });
      break;
    case 'toga':
      shapes.push({ d: body(118, 18), role: 'garment' });
      shapes.push({
        d: `M ${cx - 104} ${bottom} L ${cx - 30} ${shoulderY + 2} L ${cx + 6} ${shoulderY + 16} L ${cx - 40} ${bottom} Z`,
        role: 'trim',
        opacity: 0.6,
      });
      shapes.push({
        d: `M ${cx + 30} ${shoulderY + 6} C ${cx + 62} ${shoulderY + 30}, ${cx + 76} ${shoulderY + 70}, ${cx + 78} ${bottom} L ${cx + 48} ${bottom} C ${cx + 46} ${shoulderY + 76}, ${cx + 36} ${shoulderY + 40}, ${cx + 18} ${shoulderY + 22} Z`,
        role: 'trim',
        opacity: 0.45,
      });
      break;
    case 'modern-jacket':
      shapes.push({ d: body(112, 20), role: 'garment' });
      shapes.push({
        d: `M ${cx - 30} ${shoulderY + 4} L ${cx} ${shoulderY + 44} L ${cx + 30} ${shoulderY + 4} L ${cx + 14} ${bottom} L ${cx - 14} ${bottom} Z`,
        role: 'trim',
        opacity: 0.5,
      });
      break;
  }

  return shapes;
}

export function buildCollarPath(g: FaceGeometry): string {
  const { cx, rx, neckTopY, shoulderY } = g;
  return [
    `M ${cx - rx * 0.52} ${neckTopY}`,
    `C ${cx - rx * 0.62} ${shoulderY - 14}, ${cx + rx * 0.62} ${shoulderY - 14}, ${cx + rx * 0.52} ${neckTopY}`,
    `L ${cx + rx * 0.34} ${neckTopY - 6}`,
    `L ${cx - rx * 0.34} ${neckTopY - 6}`,
    'Z',
  ].join(' ');
}

export function buildNeckPath(g: FaceGeometry): string {
  const { cx, rx, neckTopY, shoulderY } = g;
  return [
    `M ${cx - rx * 0.34} ${neckTopY - 26}`,
    `L ${cx - rx * 0.4} ${shoulderY - 6}`,
    `C ${cx - rx * 0.2} ${shoulderY + 4}, ${cx + rx * 0.2} ${shoulderY + 4}, ${cx + rx * 0.4} ${shoulderY - 6}`,
    `L ${cx + rx * 0.34} ${neckTopY - 26}`,
    'Z',
  ].join(' ');
}

export function buildNosePath(g: FaceGeometry): string {
  const { cx, eyeY, noseBottomY } = g;
  return [
    `M ${cx - 3} ${eyeY + 8}`,
    `C ${cx - 6} ${noseBottomY - 16}, ${cx - 11} ${noseBottomY - 6}, ${cx - 8} ${noseBottomY}`,
    `C ${cx - 5} ${noseBottomY + 4}, ${cx + 5} ${noseBottomY + 4}, ${cx + 8} ${noseBottomY}`,
  ].join(' ');
}

export function buildBrowPath(g: FaceGeometry, side: -1 | 1): string {
  const { cx, browY, browDX } = g;
  const inner = cx + side * (browDX - 13);
  const outer = cx + side * (browDX + 13);
  return [
    `M ${inner} ${browY + 3}`,
    `C ${cx + side * browDX * 0.94} ${browY - 5}, ${cx + side * browDX * 1.18} ${browY - 3}, ${outer} ${browY + 4}`,
  ].join(' ');
}

export interface MouthGeometry {
  outer: string;
  cavity: string;
  cavityOpacity: number;
  teethHeight: number;
  teethY: number;
  teethWidth: number;
}

export function buildMouth(
  g: FaceGeometry,
  open: number,
  width: number,
  corner: number,
): MouthGeometry {
  const openness = clamp01(open);
  const spread = clamp01(width);
  const hw = g.mouthHalfWidth * (0.62 + 0.5 * spread);
  const oh = 13 * openness;
  const lift = corner * 4.5;
  const y = g.mouthY;
  const cx = g.cx;

  const outer = [
    `M ${cx - hw} ${y - lift}`,
    `C ${cx - hw * 0.55} ${y - oh * 0.42 - lift * 0.4}, ${cx + hw * 0.55} ${y - oh * 0.42 - lift * 0.4}, ${cx + hw} ${y - lift}`,
    `C ${cx + hw * 0.6} ${y + oh * 1.02}, ${cx - hw * 0.6} ${y + oh * 1.02}, ${cx - hw} ${y - lift}`,
    'Z',
  ].join(' ');

  const cavityScale = 0.74;
  const chw = hw * cavityScale;
  const coh = oh * 0.86;
  const cavity = [
    `M ${cx - chw} ${y - lift * 0.4}`,
    `C ${cx - chw * 0.5} ${y - coh * 0.3}, ${cx + chw * 0.5} ${y - coh * 0.3}, ${cx + chw} ${y - lift * 0.4}`,
    `C ${cx + chw * 0.55} ${y + coh}, ${cx - chw * 0.55} ${y + coh}, ${cx - chw} ${y - lift * 0.4}`,
    'Z',
  ].join(' ');

  return {
    outer,
    cavity,
    cavityOpacity: clamp01((openness - 0.1) / 0.28),
    teethHeight: Math.min(3.6, 1.4 + openness * 2.6),
    teethY: y - lift * 0.4 - coh * 0.28,
    teethWidth: chw * 1.5,
  };
}

export interface EmotionAdjust {
  browLift: number;
  browTilt: number;
  mouthCorner: number;
  lidBias: number;
  eyeScale: number;
  headTilt: number;
  gazeY: number;
}

export const EMOTION_ADJUST: Record<Emotion, EmotionAdjust> = {
  neutral: {
    browLift: 0,
    browTilt: 0,
    mouthCorner: 0,
    lidBias: 0,
    eyeScale: 1,
    headTilt: 0,
    gazeY: 0,
  },
  joy: {
    browLift: 0.22,
    browTilt: -3,
    mouthCorner: 0.75,
    lidBias: 0.22,
    eyeScale: 0.94,
    headTilt: 2,
    gazeY: 0,
  },
  thought: {
    browLift: -0.08,
    browTilt: 4,
    mouthCorner: -0.1,
    lidBias: 0.12,
    eyeScale: 0.98,
    headTilt: -5,
    gazeY: -0.55,
  },
  surprise: {
    browLift: 0.72,
    browTilt: -2,
    mouthCorner: 0.05,
    lidBias: -0.18,
    eyeScale: 1.16,
    headTilt: 0,
    gazeY: -0.1,
  },
  stern: {
    browLift: -0.34,
    browTilt: 9,
    mouthCorner: -0.42,
    lidBias: 0.16,
    eyeScale: 0.96,
    headTilt: 1.5,
    gazeY: 0,
  },
  sorrow: {
    browLift: -0.16,
    browTilt: -7,
    mouthCorner: -0.55,
    lidBias: 0.26,
    eyeScale: 0.92,
    headTilt: -3,
    gazeY: 0.4,
  },
};

export function resolveFill(role: ShapeRole, appearance: AvatarAppearance): string {
  switch (role) {
    case 'hair':
      return appearance.hairColor;
    case 'skin':
      return appearance.skinTone;
    case 'skinShade':
      return appearance.skinShade;
    case 'garment':
      return appearance.garmentColor;
    case 'trim':
      return appearance.garmentTrim;
    case 'accent':
      return appearance.accessoryColor;
    case 'dark':
      return '#241512';
  }
}
