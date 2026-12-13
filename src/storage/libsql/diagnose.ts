import type { UrlProblem } from '../url';
import {
  execute,
  isMissingTable,
  LibsqlError,
  NetworkError,
  normalizeLibsqlUrl,
  refusalOf,
  type Conn,
} from './client';
import { checkJournal, readJournal } from './migrate';
import { DOCS, MIGRATION_LIST, type Migration } from './schema';

/**
 * Connection test in plain terms (SPEC §7.7). Each step rules out one cause.
 * - `unreachable` covers network down, CORS refused and mixed content blocked by the browser: `fetch` does not say which.
 * - `bad_key`: the server refuses the token (or asks for one: a server with authentication answers 401 without it).
 * - `read_only`: the token is valid but cannot write; the app needs to.
 */
export type DiagnoseProblem =
  | UrlProblem
  | 'unreachable'
  | 'not_libsql'
  | 'bad_key'
  | 'read_only'
  | 'schema_missing'
  | 'schema_too_recent'
  | 'unexpected';

export type Diagnosis =
  { ok: true; url: string; schemaVersion: number } | { ok: false; problem: DiagnoseProblem; detail?: string };

const no = (problem: DiagnoseProblem, detail?: string): Diagnosis =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

export async function diagnose(
  rawUrl: string,
  token: string,
  migrations: readonly Migration[] = MIGRATION_LIST,
): Promise<Diagnosis> {
  const n = normalizeLibsqlUrl(rawUrl);
  if (!n.ok) return no(n.problem);
  const conn: Conn = { base: n.url, token };
  try {
    const journal = await readJournal(conn);
    if (journal === null) return no('schema_missing');
    if ((await checkJournal(journal, migrations)) === 'schema_too_recent') return no('schema_too_recent');
    // A statement that changes nothing, to learn whether this token may write.
    await execute(conn, { sql: `UPDATE ${DOCS} SET stamp = stamp WHERE 0` });
    return { ok: true, url: conn.base, schemaVersion: journal.size };
  } catch (e) {
    if (e instanceof NetworkError) return no('unreachable');
    const refused = refusalOf(e);
    if (refused) return no(refused);
    if (isMissingTable(e)) return no('schema_missing');
    return no('unexpected', e instanceof LibsqlError ? e.detail : e instanceof Error ? e.message : undefined);
  }
}
