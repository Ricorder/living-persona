'use client';

import { useEffect, useState } from 'react';
import type { HealthReport } from '@/shared/types/health';
import type { SystemHealthState } from './chat.types';

const INITIAL: SystemHealthState = {
  checked: false,
  llmOk: false,
  ttsOk: false,
  detail: 'проверяем службы…',
};

export function useSystemHealth(): SystemHealthState {
  const [state, setState] = useState<SystemHealthState>(INITIAL);

  useEffect(() => {
    let cancelled = false;

    const probe = async (): Promise<void> => {
      try {
        const response = await fetch('/api/health', { cache: 'no-store' });
        const report = (await response.json()) as HealthReport;
        if (cancelled) return;

        // Только модель блокирует диалог. Голос, поиск по фактам и база деградируют
        // мягко, поэтому их проблемы показываем примечанием, а не красным индикатором.
        const problems = [report.llm.ok ? null : `модель: ${report.llm.detail}`].filter(
          (item): item is string => item !== null,
        );

        setState({
          checked: true,
          llmOk: report.llm.ok,
          ttsOk: report.tts.ok,
          detail:
            problems.length === 0
              ? [
                  `${report.llm.provider} · ${report.llm.model}`,
                  report.tts.ok ? report.tts.provider : report.tts.detail,
                  report.retrieval.enabled ? `поиск: ${report.retrieval.model}` : 'поиск: выкл',
                  report.retrieval.ok ? null : report.retrieval.detail,
                  report.db.ok ? null : report.db.detail,
                ]
                  .filter((item): item is string => item !== null)
                  .join(' · ')
              : problems.join(' · '),
        });
      } catch {
        if (cancelled) return;
        setState({
          checked: true,
          llmOk: false,
          ttsOk: false,
          detail: 'не удалось получить состояние служб',
        });
      }
    };

    void probe();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
