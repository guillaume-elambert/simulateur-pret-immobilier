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

/** The request never reached a PocketBase answer: network down, CORS refused, mixed content, bad host. */
export class NetworkError extends Error {}

export type UrlProblem = 'invalid_url' | 'mixed_content';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Base URL without trailing slash, or the reason it cannot be used from this page. */
export function normalizeUrl(
  input: string,
  pageProtocol: string = typeof location === 'undefined' ? 'https:' : location.protocol,
): { ok: true; url: string } | { ok: false; problem: UrlProblem } {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return { ok: false, problem: 'invalid_url' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, problem: 'invalid_url' };
  // An https page cannot call http:// (mixed content), except loopback addresses, which browsers treat as trustworthy.
  if (pageProtocol === 'https:' && u.protocol === 'http:' && !LOCAL_HOSTS.has(u.hostname)) {
    return { ok: false, problem: 'mixed_content' };
  }
  return { ok: true, url: `${u.origin}${u.pathname.replace(/\/+$/, '')}` };
}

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
