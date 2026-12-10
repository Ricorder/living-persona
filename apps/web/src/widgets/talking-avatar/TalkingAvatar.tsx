'use client';

import type { LipSyncSource } from '@lp/avatar';
import { useId, useMemo, useRef } from 'react';
import { cx } from '@/shared/lib/cx';
import {
  buildBrowPath,
  buildCollarPath,
  buildFacePath,
  buildFacialHairShapes,
  buildGarmentShapes,
  buildHairShapes,
  buildMouth,
  buildNeckPath,
  buildNosePath,
  EMOTION_ADJUST,
  faceGeometry,
  resolveFill,
  type ShapeSpec,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from './portrait-geometry';
import styles from './TalkingAvatar.module.css';
import type { TalkingAvatarProps } from './TalkingAvatar.types';
import { useAvatarRig } from './useAvatarRig';

const NOOP_LIP_SYNC = (): LipSyncSource | null => null;

export function TalkingAvatar({
  appearance,
  emotion = 'neutral',
  speaking = false,
  getLipSync,
  size = 'md',
  label,
  className,
}: TalkingAvatarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const geometry = useMemo(
    () => faceGeometry(appearance.faceShape, appearance.ageLook),
    [appearance.faceShape, appearance.ageLook],
  );
  const facePath = useMemo(() => buildFacePath(geometry), [geometry]);
  const hair = useMemo(
    () => buildHairShapes(appearance.hairStyle, geometry),
    [appearance.hairStyle, geometry],
  );
  const facialHair = useMemo(
    () => buildFacialHairShapes(appearance.facialHair, geometry),
    [appearance.facialHair, geometry],
  );
  const garment = useMemo(
    () => buildGarmentShapes(appearance.garment, geometry),
    [appearance.garment, geometry],
  );
  const initialMouth = useMemo(
    () => buildMouth(geometry, 0.04, 0.5, EMOTION_ADJUST[emotion].mouthCorner),
    [geometry, emotion],
  );

  const lipSyncGetter = useMemo(() => getLipSync ?? NOOP_LIP_SYNC, [getLipSync]);
  useAvatarRig({ containerRef, getLipSync: lipSyncGetter, speaking, emotion, geometry });

  const { cx: centerX, cy, rx, ry, eyeY, eyeDX, eyeRX, eyeRY, mouthY, earY } = geometry;

  const renderShapes = (specs: readonly ShapeSpec[], prefix: string) =>
    specs.map((spec) => (
      <path
        key={`${prefix}-${spec.role}-${spec.d.length}-${spec.d.slice(0, 24)}`}
        d={spec.d}
        fill={resolveFill(spec.role, appearance)}
        opacity={spec.opacity ?? 1}
      />
    ));

  const eye = (sign: -1 | 1) => {
    const x = centerX + sign * eyeDX;
    return (
      <g key={sign} data-part={sign === -1 ? 'eye-left' : 'eye-right'}>
        <ellipse cx={x} cy={eyeY} rx={eyeRX} ry={eyeRY} fill="#f4eee3" />
        <ellipse
          cx={x}
          cy={eyeY}
          rx={eyeRX}
          ry={eyeRY}
          fill="none"
          stroke={appearance.skinShade}
          strokeWidth={0.9}
          opacity={0.65}
        />
        <g data-part={sign === -1 ? 'iris-left' : 'iris-right'}>
          <circle cx={x} cy={eyeY} r={eyeRY * 0.78} fill={appearance.eyeColor} />
          <circle cx={x} cy={eyeY} r={eyeRY * 0.36} fill="#171110" />
          <circle
            cx={x - eyeRY * 0.24}
            cy={eyeY - eyeRY * 0.3}
            r={eyeRY * 0.18}
            fill="#fff"
            opacity={0.85}
          />
        </g>
        <ellipse
          data-part={sign === -1 ? 'lid-left' : 'lid-right'}
          cx={x}
          cy={eyeY}
          rx={eyeRX * 1.05}
          ry={0.4}
          fill={appearance.skinTone}
          stroke={appearance.skinShade}
          strokeWidth={0.9}
        />
        <path
          d={`M ${x - eyeRX} ${eyeY - eyeRY * 1.05} Q ${x} ${eyeY - eyeRY * 1.6} ${x + eyeRX} ${eyeY - eyeRY * 1.05}`}
          fill="none"
          stroke={appearance.skinShade}
          strokeWidth={1.1}
          opacity={0.55}
        />
      </g>
    );
  };

  const accessory = (() => {
    switch (appearance.accessory) {
      case 'crown':
        return (
          <path
            d={`M ${centerX - 40} ${cy - ry * 0.98} l 10 -22 l 12 16 l 18 -26 l 18 26 l 12 -16 l 10 22 Z`}
            fill={appearance.accessoryColor}
            stroke="#6b5320"
            strokeWidth={1.2}
          />
        );
      case 'monocle':
        return (
          <g>
            <circle
              cx={centerX + eyeDX}
              cy={eyeY}
              r={eyeRX * 1.5}
              fill="#cfe4ef"
              fillOpacity={0.16}
              stroke={appearance.accessoryColor}
              strokeWidth={2}
            />
            <path
              d={`M ${centerX + eyeDX + eyeRX * 1.4} ${eyeY + eyeRX} q 8 26 -2 44`}
              fill="none"
              stroke={appearance.accessoryColor}
              strokeWidth={1.4}
              opacity={0.8}
            />
          </g>
        );
      case 'earring':
        return (
          <circle
            cx={centerX - rx * 1.0}
            cy={earY + 14}
            r={3.4}
            fill={appearance.accessoryColor}
            stroke="#5d4a1d"
            strokeWidth={0.8}
          />
        );
      case 'necklace':
        return (
          <path
            d={`M ${centerX - rx * 0.5} ${geometry.neckTopY + 26} Q ${centerX} ${geometry.neckTopY + 52} ${centerX + rx * 0.5} ${geometry.neckTopY + 26}`}
            fill="none"
            stroke={appearance.accessoryColor}
            strokeWidth={2.6}
            strokeLinecap="round"
          />
        );
      case 'sash':
      case 'none':
        return null;
    }
  })();

  const wrinkles =
    appearance.ageLook === 'young' ? null : (
      <g
        fill="none"
        stroke={appearance.skinShade}
        strokeLinecap="round"
        opacity={appearance.ageLook === 'old' ? 0.5 : 0.3}
      >
        <path
          d={`M ${centerX - rx * 0.5} ${cy - ry * 0.56} Q ${centerX} ${cy - ry * 0.66} ${centerX + rx * 0.5} ${cy - ry * 0.56}`}
          strokeWidth={1.5}
        />
        <path
          d={`M ${centerX - rx * 0.42} ${cy - ry * 0.44} Q ${centerX} ${cy - ry * 0.52} ${centerX + rx * 0.42} ${cy - ry * 0.44}`}
          strokeWidth={1.3}
        />
        <path
          d={`M ${centerX - eyeDX * 0.62} ${mouthY - 12} Q ${centerX - eyeDX * 0.86} ${mouthY + 6} ${centerX - eyeDX * 0.66} ${mouthY + 16}`}
          strokeWidth={1.4}
        />
        <path
          d={`M ${centerX + eyeDX * 0.62} ${mouthY - 12} Q ${centerX + eyeDX * 0.86} ${mouthY + 6} ${centerX + eyeDX * 0.66} ${mouthY + 16}`}
          strokeWidth={1.4}
        />
      </g>
    );

  return (
    <div
      ref={containerRef}
      className={cx(styles.frame, styles[size], className)}
      data-speaking={speaking ? 'true' : 'false'}
    >
      <svg
        className={styles.portrait}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="img"
        aria-label={label ?? `Портрет персонажа`}
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id={`bg-${uid}`} cx="50%" cy="34%" r="76%">
            <stop offset="0%" stopColor={appearance.backdropInner} />
            <stop offset="100%" stopColor={appearance.backdropOuter} />
          </radialGradient>
          <radialGradient id={`skin-${uid}`} cx="40%" cy="32%" r="74%">
            <stop offset="0%" stopColor={appearance.skinTone} />
            <stop offset="100%" stopColor={appearance.skinShade} />
          </radialGradient>
          <radialGradient id={`vignette-${uid}`} cx="50%" cy="44%" r="64%">
            <stop offset="58%" stopColor="#000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.6" />
          </radialGradient>
          <filter id={`soft-${uid}`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="16" />
          </filter>
          <clipPath id={`face-${uid}`}>
            <path d={facePath} />
          </clipPath>
          <clipPath id={`mouth-${uid}`}>
            <path data-part="cavity-clip" d={initialMouth.cavity} />
          </clipPath>
        </defs>

        <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill={`url(#bg-${uid})`} />
        <ellipse
          data-part="glow"
          cx={centerX}
          cy={cy}
          rx={rx * 1.7}
          ry={ry * 1.5}
          fill={appearance.garmentTrim}
          filter={`url(#soft-${uid})`}
          opacity={0.14}
        />
        <ellipse
          cx={centerX}
          cy={cy + 8}
          rx={rx * 1.95}
          ry={ry * 1.78}
          fill="none"
          stroke={appearance.garmentTrim}
          strokeWidth={2}
          opacity={0.34}
        />
        <ellipse
          cx={centerX}
          cy={cy + 8}
          rx={rx * 2.08}
          ry={ry * 1.88}
          fill="none"
          stroke={appearance.garmentTrim}
          strokeWidth={0.8}
          opacity={0.2}
        />

        {renderShapes(garment, 'garment')}
        <path d={buildNeckPath(geometry)} fill={appearance.skinShade} />
        <path d={buildCollarPath(geometry)} fill={appearance.garmentTrim} opacity={0.92} />

        <g data-part="head">
          {renderShapes(hair.back, 'hair-back')}

          <ellipse
            cx={centerX - rx * 1.0}
            cy={earY}
            rx={7.4}
            ry={11.4}
            fill={appearance.skinShade}
          />
          <ellipse
            cx={centerX + rx * 1.0}
            cy={earY}
            rx={7.4}
            ry={11.4}
            fill={appearance.skinShade}
          />

          <path d={facePath} fill={`url(#skin-${uid})`} />
          <g clipPath={`url(#face-${uid})`}>
            <path
              d={`M ${centerX + rx * 0.34} ${cy - ry} L ${centerX + rx * 1.4} ${cy - ry} L ${centerX + rx * 1.4} ${cy + ry * 1.2} L ${centerX + rx * 0.1} ${cy + ry * 1.2} Z`}
              fill={appearance.skinShade}
              opacity={0.3}
            />
            <ellipse
              cx={centerX - eyeDX * 1.24}
              cy={mouthY - 16}
              rx={13}
              ry={8}
              fill={appearance.blush}
              opacity={0.24}
            />
            <ellipse
              cx={centerX + eyeDX * 1.24}
              cy={mouthY - 16}
              rx={13}
              ry={8}
              fill={appearance.blush}
              opacity={0.24}
            />
            {wrinkles}
          </g>

          {[-1, 1].map((sign) => (
            <g key={sign} data-part={sign === -1 ? 'brow-left' : 'brow-right'}>
              <path
                d={buildBrowPath(geometry, sign as -1 | 1)}
                fill="none"
                stroke={appearance.hairColor}
                strokeWidth={3.2 * appearance.browThickness}
                strokeLinecap="round"
                opacity={0.92}
              />
            </g>
          ))}

          {eye(-1)}
          {eye(1)}

          <path
            d={buildNosePath(geometry)}
            fill="none"
            stroke={appearance.skinShade}
            strokeWidth={2.4}
            strokeLinecap="round"
            opacity={0.85}
          />
          <ellipse
            cx={centerX - 6.4}
            cy={geometry.noseBottomY + 1}
            rx={2.1}
            ry={1.4}
            fill={appearance.skinShade}
            opacity={0.7}
          />
          <ellipse
            cx={centerX + 6.4}
            cy={geometry.noseBottomY + 1}
            rx={2.1}
            ry={1.4}
            fill={appearance.skinShade}
            opacity={0.7}
          />

          {renderShapes(facialHair.back, 'beard-back')}

          <g>
            <path data-part="mouth" d={initialMouth.outer} fill={appearance.blush} />
            <path data-part="cavity" d={initialMouth.cavity} fill="#3d1d1d" opacity={0} />
            <rect
              data-part="teeth"
              x={centerX - initialMouth.teethWidth / 2}
              y={initialMouth.teethY}
              width={initialMouth.teethWidth}
              height={initialMouth.teethHeight}
              rx={1.8}
              fill="#f7f2e7"
              opacity={0}
              clipPath={`url(#mouth-${uid})`}
            />
          </g>

          {renderShapes(facialHair.front, 'moustache')}
          {renderShapes(hair.front, 'hair-front')}
          {accessory}
        </g>

        <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill={`url(#vignette-${uid})`} />
      </svg>

      {speaking ? (
        <span className={styles.live}>
          <span className={styles.liveDot} />
          говорит
        </span>
      ) : null}
    </div>
  );
}
