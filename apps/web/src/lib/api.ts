import type { ApiError } from '@bs/shared';

/**
 * One fetch wrapper, because the API has exactly one error shape and the UI should
 * have exactly one code path for it. See docs/05-api-contract.md.
 */

/** Carries the server's player-facing message, which is written to be shown. */
export class ApiRequestError extends Error {
  constructor(
    readonly code: ApiError['error']['code'],
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

const GENERIC = 'Could not reach the game. Check your connection and try again.';
const API_ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${API_ORIGIN}/api${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), init);
  } catch (cause) {
    // A network failure and an abort look the same here; the caller distinguishes
    // them by checking its own AbortSignal.
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiRequestError('INTERNAL', GENERIC);
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (body as ApiError | null)?.error;
    throw new ApiRequestError(error?.code ?? 'INTERNAL', error?.message ?? GENERIC);
  }

  return body as T;
}

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, signal === undefined ? undefined : { signal });
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
