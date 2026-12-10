import type { LipSyncSource } from '@lp/avatar';
import type { AvatarAppearance, Emotion } from '@lp/contracts';
import type { RefObject } from 'react';
import type { FaceGeometry } from './portrait-geometry';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface TalkingAvatarProps {
  appearance: AvatarAppearance;
  emotion?: Emotion;
  speaking?: boolean;
  getLipSync?: () => LipSyncSource | null;
  size?: AvatarSize;
  label?: string;
  className?: string;
}

export interface PortraitNodes {
  head: SVGGElement | null;
  mouth: SVGPathElement | null;
  cavity: SVGPathElement | null;
  cavityClip: SVGPathElement | null;
  teeth: SVGRectElement | null;
  lidLeft: SVGEllipseElement | null;
  lidRight: SVGEllipseElement | null;
  irisLeft: SVGGElement | null;
  irisRight: SVGGElement | null;
  eyeLeft: SVGGElement | null;
  eyeRight: SVGGElement | null;
  browLeft: SVGGElement | null;
  browRight: SVGGElement | null;
  glow: SVGEllipseElement | null;
}

export interface AvatarRigOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  getLipSync: () => LipSyncSource | null;
  speaking: boolean;
  emotion: Emotion;
  geometry: FaceGeometry;
}
