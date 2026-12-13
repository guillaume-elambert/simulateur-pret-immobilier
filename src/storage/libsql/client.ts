import { NetworkError } from '../errors';
import { normalizeUrl } from '../url';

export { NetworkError };

/**
 * Minimal libSQL client (ADR-010: `fetch` only, no SDK): the Hrana 3 "pipeline" protocol over HTTP, as served by
 * `sqld` (self-hosted) and by Turso. One request carries a whole transaction, which is what makes a compare-and-swap
 * atomic. The token (a JWT the user keeps) is sent as `Authorization: Bearer`; a server without authentication
 * (a local `sqld`) takes no token.
 */
export class LibsqlError extends Error {
  constructor(
    /** HTTP status; 200 for an SQL error reported inside a successful pipeline. */
    readonly status: number,
    readonly detail: string,
    readonly code?: string,
  ) {
    super(`libSQL ${status}: ${detail}`);
  }
}

export interface Conn {
  /** Base address without trailing slash. */
  base: string;
  /** Access token; empty for a server without authentication. */
  token: string;
}

/** `libsql://` is Turso's way of writing `https://`. */
export function normalizeLibsqlUrl(raw: string, pageProtocol?: string) {
  return normalizeUrl(raw.trim().replace(/^libsql:/i, 'https:'), pageProtocol);
}

export type Arg = string | number | null;
type WireArg =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string };
const wireArg = (a: Arg): WireArg =>
  a === null
    ? { type: 'null' }
    : typeof a === 'string'
      ? { type: 'text', value: a }
      : Number.isInteger(a)
        ? { type: 'integer', value: String(a) }
        : { type: 'float', value: a };

export interface Stmt {
  sql: string;
  args?: readonly Arg[];
}
const wireStmt = (s: Stmt) => ({ sql: s.sql, args: (s.args ?? []).map(wireArg) });

type Cell =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string }
  | { type: 'blob'; base64: string };
interface WireResult {
  cols: { name: string | null }[];
  rows: Cell[][];
  affected_row_count: number;
}

/** What a statement answered: rows as objects keyed by column name, and how many rows it changed. */
export interface Result {
  rows: Record<string, string | number | null>[];
  changes: number;
}

const decodeCell = (c: Cell): string | number | null =>
  c.type === 'null' ? null : c.type === 'integer' ? Number(c.value) : c.type === 'blob' ? c.base64 : c.value;

function decode(r: WireResult): Result {
  const names = r.cols.map((c, i) => c.name ?? String(i));
  return {
    rows: r.rows.map((row) => Object.fromEntries(row.map((cell, i) => [names[i]!, decodeCell(cell)]))),
    changes: r.affected_row_count,
  };
}

export interface StepError {
  message: string;
  code?: string;
}
type Condition = { type: 'ok'; step: number } | { type: 'not'; cond: Condition } | { type: 'is_autocommit' };
export interface Step {
  stmt: Stmt;
  condition?: Condition;
}

interface PipelineItem {
  type: 'ok' | 'error';
  response?: {
    type: string;
    result?: WireResult & { step_results?: (WireResult | null)[]; step_errors?: (StepError | null)[] };
  };
  error?: StepError;
}

const TIMEOUT_MS = 15_000;

async function pipeline(conn: Conn, requests: unknown[]): Promise<PipelineItem[]> {
  let res: Response;
  try {
    res = await fetch(`${conn.base}/v3/pipeline`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(conn.token ? { authorization: `Bearer ${conn.token}` } : {}),
      },
      body: JSON.stringify({ requests: [...requests, { type: 'close' }] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON: the caller sees the status */
  }
  const error =
    typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error
      : '';
  if (!res.ok) throw new LibsqlError(res.status, error || text.slice(0, 200));
  const results = (body as { results?: PipelineItem[] } | null)?.results;
  if (!Array.isArray(results)) throw new LibsqlError(res.status, 'not a libSQL answer');
  return results.slice(0, -1); // the trailing `close`
}

/** One statement. An SQL error is thrown as a `LibsqlError` (status 200, with the engine's message). */
export async function execute(conn: Conn, stmt: Stmt): Promise<Result> {
  const [item] = await pipeline(conn, [{ type: 'execute', stmt: wireStmt(stmt) }]);
  if (item?.type !== 'ok' || !item.response?.result) {
    throw new LibsqlError(200, item?.error?.message ?? 'no answer', item?.error?.code);
  }
  return decode(item.response.result);
}

export interface BatchOutcome {
  results: (Result | null)[];
  errors: (StepError | null)[];
}

/** Steps run in order on one connection; a step whose condition is false is skipped (its result and error are null). */
export async function batch(conn: Conn, steps: readonly Step[]): Promise<BatchOutcome> {
  const [item] = await pipeline(conn, [
    {
      type: 'batch',
      batch: {
        steps: steps.map((s) => ({
          stmt: wireStmt(s.stmt),
          ...(s.condition ? { condition: s.condition } : {}),
        })),
      },
    },
  ]);
  const r = item?.response?.result;
  if (item?.type !== 'ok' || !r?.step_results || !r.step_errors) {
    throw new LibsqlError(200, item?.error?.message ?? 'no answer', item?.error?.code);
  }
  return {
    results: r.step_results.map((x) => (x ? decode(x) : null)),
    errors: r.step_errors,
  };
}

export interface TransactionOutcome {
  committed: boolean;
  /** One entry per statement given (none for BEGIN / COMMIT / ROLLBACK). */
  results: (Result | null)[];
  /** The first statement that failed, or the failure of BEGIN / COMMIT. */
  error: StepError | null;
}

const isBusy = (e: StepError | null) => e !== null && /database is locked|SQLITE_BUSY/i.test(e.message);
const pause = () => new Promise((r) => setTimeout(r, 25 + Math.random() * 100));

/**
 * `statements` as ONE transaction in ONE request: nothing is applied unless every statement succeeded and the commit
 * went through. A write lock taken at the start (`BEGIN IMMEDIATE`) makes concurrent writers queue, and a busy
 * database is retried a few times (nothing has been applied then).
 */
export async function transaction(conn: Conn, statements: readonly Stmt[]): Promise<TransactionOutcome> {
  const n = statements.length;
  const steps: Step[] = [
    { stmt: { sql: 'BEGIN IMMEDIATE' } },
    ...statements.map((stmt, i) => ({ stmt, condition: { type: 'ok', step: i } }) satisfies Step),
    { stmt: { sql: 'COMMIT' }, condition: { type: 'ok', step: n } },
    { stmt: { sql: 'ROLLBACK' }, condition: { type: 'not', cond: { type: 'is_autocommit' } } },
  ];
  for (let attempt = 0; ; attempt += 1) {
    const out = await batch(conn, steps);
    const committed = out.results[n + 1] !== null && out.errors[n + 1] === null;
    const error = out.errors.find((e) => e !== null) ?? null;
    if (!committed && isBusy(error) && attempt < 8) {
      await pause();
      continue;
    }
    return { committed, results: out.results.slice(1, n + 1), error };
  }
}

/** Whether the server answers at all (any HTTP answer below 500), without credentials. */
export async function ping(conn: Conn): Promise<boolean> {
  try {
    const res = await fetch(`${conn.base}/health`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.status < 500;
  } catch {
    return false;
  }
}

export type Refusal = 'bad_key' | 'read_only' | 'not_libsql' | null;

/** What an HTTP refusal means for the user: a wrong token, a token that cannot write, or not a libSQL server at all. */
export function refusalOf(e: unknown): Refusal {
  if (!(e instanceof LibsqlError)) return null;
  if (e.status === 401) return 'bad_key';
  if (e.status === 403) return /write permission/i.test(e.detail) ? 'read_only' : 'bad_key';
  if (e.status === 404 || e.status === 405 || e.detail === 'not a libSQL answer') return 'not_libsql';
  return null;
}

/** An SQL error saying that a table is not there (the database is not prepared yet). */
export const isMissingTable = (e: unknown) => e instanceof LibsqlError && /no such table/i.test(e.detail);
