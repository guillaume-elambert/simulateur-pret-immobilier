import { NetworkError } from '../errors';
import { normalizeUrl } from '../url';

export { NetworkError, normalizeUrl };

/**
 * Minimal Supabase client (ADR-010: `fetch` only, no SDK): PostgREST for the data, RPC for the layout. Every request
 * carries the project's public key in `apikey` and the access key in `x-app-key`; the `Authorization` header is NEVER
 * sent (an Envoy/Kong in front of it may not allow it in a CORS preflight, and the access key replaces it).
 */
export interface Conn {
  /** Project address without trailing slash. */
  base: string;
  /** The project's public key (`sb_publishable_…`, or the legacy `anon` JWT): not a secret. */
  apikey: string;
  /** The access key (secret): what the row level security checks. */
  key: string;
}

export class SupabaseError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
    readonly code?: string,
  ) {
    super(`Supabase ${status}${code ? ` ${code}` : ''}: ${detail}`);
  }
}

export interface Reply<T = unknown> {
  status: number;
  body: T;
}

const TIMEOUT_MS = 15_000;

export async function request<T = unknown>(
  conn: Conn,
  method: string,
  path: string,
  options: { body?: unknown; prefer?: string } = {},
): Promise<Reply<T>> {
  let res: Response;
  try {
    res = await fetch(`${conn.base}${path}`, {
      method,
      headers: {
        apikey: conn.apikey,
        'x-app-key': conn.key,
        'content-type': 'application/json',
        accept: 'application/json',
        ...(options.prefer ? { prefer: options.prefer } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, body: body as T };
}

/** The error PostgREST (or the gateway) describes in a failed answer's body. */
export function errorOf(r: Reply): SupabaseError {
  const b = r.body as { code?: string; message?: string; hint?: string } | string | null;
  if (typeof b === 'object' && b !== null) return new SupabaseError(r.status, b.message ?? '', b.code);
  return new SupabaseError(r.status, typeof b === 'string' ? b.slice(0, 200) : '');
}

export type Refusal = 'bad_apikey' | 'bad_key' | 'script_missing' | 'not_supabase' | null;

/** What a failed answer means for the user. */
export function refusalOf(e: unknown): Refusal {
  if (!(e instanceof SupabaseError)) return null;
  const { status, code } = e;
  if (code === '42501') return 'bad_key'; // our functions refuse a request without the access key
  // The function the setup script creates is not there (PostgREST's own answer, or the database's when its schema
  // cache is stale: 3F000 schema missing, 42883 function missing).
  if (code === 'PGRST202' || code === '3F000' || code === '42883') return 'script_missing';
  if (code === 'PGRST205') return 'script_missing'; // table not known to the API (layout not applied yet)
  if (status === 401 || status === 403) return 'bad_apikey'; // refused by the gateway, before our code
  if (status === 404 && !code) return 'not_supabase'; // a database error code (e.g. 42P01) is not "not Supabase"
  return null;
}

/** Whether the project answers at all (any HTTP answer below 500). */
export async function ping(conn: Conn): Promise<boolean> {
  try {
    const res = await fetch(`${conn.base}/rest/v1/`, {
      headers: { apikey: conn.apikey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status < 500;
  } catch {
    return false;
  }
}
