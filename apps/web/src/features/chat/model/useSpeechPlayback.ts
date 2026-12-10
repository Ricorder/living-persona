'use client';

import { AmplitudeLipSync, BlendedLipSync, CueLipSync, type LipSyncSource } from '@lp/avatar';
import { type CharacterVoice, SPEECH_HEADER, type SpeechResult } from '@lp/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LipSyncMode, SpeechPlaybackState } from './chat.types';

interface WindowWithWebkitAudio {
  webkitAudioContext?: typeof AudioContext;
}

export interface SpeechPlayback extends SpeechPlaybackState {
  speak: (text: string, voice: CharacterVoice) => Promise<void>;
  stop: () => void;
  unlock: () => void;
  getLipSync: () => LipSyncSource | null;
  lastSpeech: SpeechResult | null;
  lipSyncMode: LipSyncMode;
}

export function useSpeechPlayback(): SpeechPlayback {
  const [speaking, setSpeaking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSpeech, setLastSpeech] = useState<SpeechResult | null>(null);
  const [lipSyncMode, setLipSyncMode] = useState<LipSyncMode>(null);

  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lipSyncRef = useRef<LipSyncSource | null>(null);
  const tokenRef = useRef(0);

  const releaseLipSync = useCallback(() => {
    lipSyncRef.current?.dispose();
    lipSyncRef.current = null;
  }, []);

  const ensureContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const Constructor =
      window.AudioContext ?? (window as unknown as WindowWithWebkitAudio).webkitAudioContext;
    if (!Constructor) return null;

    if (!contextRef.current) contextRef.current = new Constructor();
    if (contextRef.current.state === 'suspended') void contextRef.current.resume();
    return contextRef.current;
  }, []);

  const unlock = useCallback(() => {
    ensureContext();
  }, [ensureContext]);

  const stop = useCallback(() => {
    tokenRef.current += 1;
    const source = sourceRef.current;
    sourceRef.current = null;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // источник уже остановлен
      }
    }
    releaseLipSync();
    setSpeaking(false);
    setPreparing(false);
    setLipSyncMode(null);
  }, [releaseLipSync]);

  const speak = useCallback(
    async (text: string, voice: CharacterVoice): Promise<void> => {
      const clean = text.trim();
      if (clean.length === 0) return;

      stop();
      const token = ++tokenRef.current;

      setPreparing(true);
      setError(null);

      try {
        const response = await fetch('/api/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: clean,
            voice: voice.ttsVoice,
            rate: voice.rate,
            pitch: voice.pitch,
          }),
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? `Сервер синтеза речи ответил ${response.status}`);
        }

        const header = response.headers.get(SPEECH_HEADER);
        const speech: SpeechResult | null = header
          ? (JSON.parse(decodeURIComponent(header)) as SpeechResult)
          : null;

        const encoded = await response.arrayBuffer();
        const context = ensureContext();
        if (!context) {
          throw new Error('Браузер не поддерживает Web Audio API — озвучка недоступна');
        }

        const audio = await context.decodeAudioData(encoded);
        if (token !== tokenRef.current) return;

        const source = context.createBufferSource();
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0;

        source.buffer = audio;
        source.connect(analyser);
        analyser.connect(context.destination);

        sourceRef.current = source;

        const startedAt = performance.now();
        const amplitude = new AmplitudeLipSync(analyser);
        const hasCues = Boolean(speech && speech.cues.length > 0);
        lipSyncRef.current =
          speech && hasCues
            ? new BlendedLipSync(new CueLipSync(speech.cues, startedAt), amplitude)
            : amplitude;
        setLipSyncMode(hasCues ? 'cues' : 'amplitude');

        source.onended = () => {
          if (token !== tokenRef.current) return;
          sourceRef.current = null;
          releaseLipSync();
          setSpeaking(false);
        };

        setLastSpeech(speech);
        setPreparing(false);
        setSpeaking(true);
        source.start();
      } catch (caught) {
        if (token !== tokenRef.current) return;
        setPreparing(false);
        setSpeaking(false);
        releaseLipSync();
        setError(caught instanceof Error ? caught.message : 'Не удалось озвучить реплику');
      }
    },
    [ensureContext, releaseLipSync, stop],
  );

  const getLipSync = useCallback((): LipSyncSource | null => lipSyncRef.current, []);

  useEffect(() => {
    return () => {
      const source = sourceRef.current;
      sourceRef.current = null;
      if (source) {
        source.onended = null;
        try {
          source.stop();
        } catch {
          // источник уже остановлен
        }
      }
      lipSyncRef.current?.dispose();
      lipSyncRef.current = null;
      const context = contextRef.current;
      contextRef.current = null;
      if (context && context.state !== 'closed') void context.close();
    };
  }, []);

  return { speaking, preparing, error, speak, stop, unlock, getLipSync, lastSpeech, lipSyncMode };
}
