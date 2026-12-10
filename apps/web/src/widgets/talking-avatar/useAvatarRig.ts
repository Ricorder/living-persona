'use client';

import {
  type AvatarFrame,
  blendFrame,
  clamp01,
  createIdleFrame,
  IdleMotion,
  type LipSyncSource,
} from '@lp/avatar';
import { useEffect, useRef } from 'react';
import {
  buildMouth,
  EMOTION_ADJUST,
  type EmotionAdjust,
  type FaceGeometry,
} from './portrait-geometry';
import type { AvatarRigOptions, PortraitNodes } from './TalkingAvatar.types';

const FRAME_STEP_MS = 1000 / 60;
const REDUCED_FRAME_STEP_MS = 1000 / 15;

function collectNodes(container: HTMLElement): PortraitNodes {
  const find = <T extends Element>(part: string): T | null =>
    container.querySelector<T>(`[data-part="${part}"]`);

  return {
    head: find<SVGGElement>('head'),
    mouth: find<SVGPathElement>('mouth'),
    cavity: find<SVGPathElement>('cavity'),
    cavityClip: find<SVGPathElement>('cavity-clip'),
    teeth: find<SVGRectElement>('teeth'),
    lidLeft: find<SVGEllipseElement>('lid-left'),
    lidRight: find<SVGEllipseElement>('lid-right'),
    irisLeft: find<SVGGElement>('iris-left'),
    irisRight: find<SVGGElement>('iris-right'),
    eyeLeft: find<SVGGElement>('eye-left'),
    eyeRight: find<SVGGElement>('eye-right'),
    browLeft: find<SVGGElement>('brow-left'),
    browRight: find<SVGGElement>('brow-right'),
    glow: find<SVGEllipseElement>('glow'),
  };
}

function paint(
  nodes: PortraitNodes,
  frame: AvatarFrame,
  adjust: EmotionAdjust,
  geometry: FaceGeometry,
): void {
  const { cx, cy, ry, eyeDX, eyeY, eyeRY, browDX, browY } = geometry;

  nodes.head?.setAttribute(
    'transform',
    `translate(0 ${(frame.headBob * 2.3).toFixed(2)}) rotate(${(frame.headTilt * 2.2 + adjust.headTilt * 0.4).toFixed(2)} ${cx} ${(cy + ry * 1.25).toFixed(1)})`,
  );

  const mouth = buildMouth(geometry, frame.mouthOpen, frame.mouthWidth, adjust.mouthCorner);
  nodes.mouth?.setAttribute('d', mouth.outer);
  nodes.cavity?.setAttribute('d', mouth.cavity);
  nodes.cavityClip?.setAttribute('d', mouth.cavity);
  nodes.cavity?.setAttribute('opacity', mouth.cavityOpacity.toFixed(3));
  nodes.teeth?.setAttribute('x', (cx - mouth.teethWidth / 2).toFixed(2));
  nodes.teeth?.setAttribute('y', mouth.teethY.toFixed(2));
  nodes.teeth?.setAttribute('width', mouth.teethWidth.toFixed(2));
  nodes.teeth?.setAttribute('height', mouth.teethHeight.toFixed(2));
  nodes.teeth?.setAttribute('opacity', (mouth.cavityOpacity * 0.92).toFixed(3));

  const lidRy = Math.max(0.4, eyeRY * 1.16 * clamp01(frame.blink + adjust.lidBias)).toFixed(2);
  nodes.lidLeft?.setAttribute('ry', lidRy);
  nodes.lidRight?.setAttribute('ry', lidRy);

  const scale = (1 + (adjust.eyeScale - 1) * 0.9).toFixed(3);
  const eyeTransform = (sign: number): string => {
    const x = cx + sign * eyeDX;
    return `translate(${x} ${eyeY}) scale(${scale}) translate(${-x} ${-eyeY})`;
  };
  nodes.eyeLeft?.setAttribute('transform', eyeTransform(-1));
  nodes.eyeRight?.setAttribute('transform', eyeTransform(1));

  const gaze = `translate(${(frame.gazeX * 3.6).toFixed(2)} ${((frame.gazeY + adjust.gazeY) * 2.4).toFixed(2)})`;
  nodes.irisLeft?.setAttribute('transform', gaze);
  nodes.irisRight?.setAttribute('transform', gaze);

  const browLift = -((frame.browLift + adjust.browLift) * 3.6);
  const browTransform = (sign: number): string => {
    const pivotX = cx + sign * (browDX - 10);
    return `translate(0 ${browLift.toFixed(2)}) rotate(${(adjust.browTilt * sign * 0.5).toFixed(2)} ${pivotX} ${browY})`;
  };
  nodes.browLeft?.setAttribute('transform', browTransform(-1));
  nodes.browRight?.setAttribute('transform', browTransform(1));

  nodes.glow?.setAttribute('opacity', (frame.speaking ? 0.46 : 0.14).toFixed(3));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useAvatarRig(options: AvatarRigOptions): void {
  const { containerRef, getLipSync, geometry } = options;

  const speakingRef = useRef(options.speaking);
  const emotionRef = useRef(options.emotion);
  const geometryRef = useRef(geometry);
  speakingRef.current = options.speaking;
  emotionRef.current = options.emotion;
  geometryRef.current = geometry;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const nodes = collectNodes(container);
    const idle = new IdleMotion(performance.now());
    const reduced = prefersReducedMotion();
    const stepMs = reduced ? REDUCED_FRAME_STEP_MS : FRAME_STEP_MS;

    let raf = 0;
    let lastPaintAt = 0;

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      if (now - lastPaintAt < stepMs) return;
      lastPaintAt = now;

      const speaking = speakingRef.current;
      const emotion = emotionRef.current;
      const lipSource: LipSyncSource | null = speaking ? getLipSync() : null;
      const lip = lipSource ? lipSource.sample(now) : {};
      const idlePart = reduced ? {} : idle.sample(now, speaking);

      const frame = blendFrame(
        { ...createIdleFrame(emotion), speaking },
        { ...idlePart, ...lip, emotion },
        1,
      );

      paint(nodes, frame, EMOTION_ADJUST[emotion], geometryRef.current);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [containerRef, getLipSync]);
}
