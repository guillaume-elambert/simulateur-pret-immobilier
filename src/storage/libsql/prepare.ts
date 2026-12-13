import { execute, LibsqlError, NetworkError, normalizeLibsqlUrl, refusalOf, type Conn } from './client';
import { applyMigration, checkJournal, readJournal } from './migrate';
import { JOURNAL_SQL, MIGRATION_LIST, type Migration } from './schema';
import type { UrlProblem } from '../url';

/**
 * Prepares a libSQL database for the app AND brings an older one up to the layout this build expects (ADR-010,
 * ADR-031): only the migrations missing from the database's journal are applied, additively, each in its own
 * transaction. libSQL has no credential reserved for changing the layout: the access token that the app keeps for
 * reading and writing is the one used here, so the upgrade is automatic and asks the user for nothing. Nothing is
 * ever replaced or removed: running it again, or from several devices at once, converges to the same layout.
 */
export type PrepareProblem =
  | UrlProblem
  | 'unreachable'
  | 'not_libsql'
  | 'bad_key'
  | 'read_only'
  | 'schema_too_recent'
  | 'checksum_mismatch'
  | 'failed';

export type PrepareResult =
  | { ok: true; url: string; from: number; to: number; applied: string[] }
  | { ok: false; problem: PrepareProblem; detail?: string };

const fail = (problem: PrepareProblem, detail?: string): PrepareResult =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

export async function prepareDatabase(
  rawUrl: string,
  token: string,
  now: string,
  migrations: readonly Migration[] = MIGRATION_LIST,
): Promise<PrepareResult> {
  const n = normalizeLibsqlUrl(rawUrl);
  if (!n.ok) return fail(n.problem);
  const conn: Conn = { base: n.url, token };
  try {
    // First, the journal table (a no-op once it exists): this is also where a wrong token, a token that cannot write
    // and an address that is not libSQL show up, before anything is changed.
    await execute(conn, { sql: JOURNAL_SQL });
    const applied = (await readJournal(conn)) ?? new Map<string, string>();
    const bad = await checkJournal(applied, migrations);
    if (bad) return fail(bad);
    const recorded: string[] = [];
    for (const m of migrations) {
      if (applied.has(m.id)) continue;
      if (await applyMigration(conn, m, now)) recorded.push(m.id);
    }
    return { ok: true, url: conn.base, from: applied.size, to: migrations.length, applied: recorded };
  } catch (e) {
    if (e instanceof NetworkError) return fail('unreachable', e.message);
    const refused = refusalOf(e);
    if (refused) return fail(refused);
    if (e instanceof LibsqlError) return fail('failed', e.detail);
    return fail('failed', e instanceof Error ? e.message : undefined);
  }
}
