import { NetworkError } from '../errors';

export { NetworkError };

/**
 * Minimal PocketBase HTTP client (ADR-010: `fetch` only, no SDK). Runtime access is by a shared key sent in the
 * `x-key` header (collection rules read `@request.headers.x_key`); no `Authorization` header is ever sent at runtime.
 * The superuser token used to prepare the database lives in memory for the duration of one call (CLAUDE.md rule 8).
 */
export class PocketBaseError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`PocketBase ${status}: ${detail}`);
  }
}

// Shared with the other hosted engines.
export { normalizeUrl, type UrlProblem } from '../url';

export interface Reply<T = unknown> {
  status: number;
  body: T;
}

export async function call<T = unknown>(
  base: string,
  method: string,
  path: string,
  options: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<Reply<T>> {
  let res: Response;
  try {
    res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...options.headers },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, body: body as T };
}

/** The message PocketBase gives for an error body, for diagnostics (never contains a secret we sent). */
export const detailOf = (body: unknown): string =>
  typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
    ? body.message
    : '';

export const keyHeaders = (key: string): Record<string, string> => ({ 'x-key': key });
