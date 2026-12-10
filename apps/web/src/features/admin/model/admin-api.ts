import type { CharacterCard } from '@lp/contracts';

export interface LocalCardSummary {
  slug: string;
  name: string;
  file: string;
  card: CharacterCard;
}

export interface AdminCatalog {
  dir: string;
  cards: LocalCardSummary[];
}

export type AdminResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; issues?: readonly string[] };

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function fetchLocalCards(): Promise<AdminResult<AdminCatalog>> {
  try {
    const response = await fetch('/api/admin/characters', { cache: 'no-store' });
    if (!response.ok) {
      return { ok: false, error: `сервер админки ответил ${response.status}` };
    }
    return { ok: true, value: (await response.json()) as AdminCatalog };
  } catch (error) {
    return { ok: false, error: reason(error) };
  }
}

export async function saveCard(
  card: unknown,
): Promise<AdminResult<{ slug: string; file: string }>> {
  try {
    const response = await fetch('/api/admin/characters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(card),
    });

    const body = (await response.json().catch(() => null)) as {
      error?: string;
      issues?: string[];
      slug?: string;
      file?: string;
    } | null;

    if (!response.ok) {
      return {
        ok: false,
        error: body?.error ?? `сервер ответил ${response.status}`,
        issues: body?.issues,
      };
    }

    return { ok: true, value: { slug: body?.slug ?? '', file: body?.file ?? '' } };
  } catch (error) {
    return { ok: false, error: reason(error) };
  }
}

export async function deleteCard(slug: string): Promise<AdminResult<{ deleted: string }>> {
  try {
    const response = await fetch(`/api/admin/characters/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      deleted?: string;
    } | null;

    if (!response.ok) {
      return { ok: false, error: body?.error ?? `сервер ответил ${response.status}` };
    }

    return { ok: true, value: { deleted: body?.deleted ?? slug } };
  } catch (error) {
    return { ok: false, error: reason(error) };
  }
}

export async function buildDraft(biography: string): Promise<AdminResult<unknown>> {
  try {
    const response = await fetch('/api/admin/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biography }),
    });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      draft?: unknown;
    } | null;

    if (!response.ok) {
      return { ok: false, error: body?.error ?? `сервер ответил ${response.status}` };
    }

    return { ok: true, value: body?.draft };
  } catch (error) {
    return { ok: false, error: reason(error) };
  }
}
