export interface HealthReport {
  llm: {
    provider: string;
    model: string;
    ok: boolean;
    detail: string;
  };
  tts: {
    provider: string;
    ok: boolean;
    detail: string;
  };
  retrieval: {
    enabled: boolean;
    model: string;
    ok: boolean;
    detail: string;
  };
  db: {
    ok: boolean;
    detail: string;
  };
}
