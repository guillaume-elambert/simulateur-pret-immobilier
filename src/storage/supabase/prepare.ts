import type { UrlProblem } from '../url';
import { NetworkError, normalizeUrl, refusalOf, request, SupabaseError, type Conn } from './client';
import { applyMigration, checkJournal, readJournal } from './migrate';
import { DOCS, MIGRATION_LIST, type Migration } from './schema';

/**
 * Brings a Supabase project whose setup script was run to the layout this build expects (ADR-010, ADR-031): only the
 * migrations missing from its journal are applied, each in one transaction on the database side. This needs the
 * administration secret (the access key cannot run DDL): it is sent in this call only, never stored or returned
 * (CLAUDE.md rule 8). The access key does not change.
 */
export type PrepareProblem =
  | UrlProblem
  | 'unreachable'
  | 'not_supabase'
  | 'bad_apikey'
  | 'bad_key'
  | 'script_missing'
  | 'bad_admin'
  | 'locked'
  | 'schema_too_recent'
  | 'checksum_mismatch'
  | 'failed';

export type PrepareResult =
  | { ok: true; url: string; from: number; to: number; applied: string[] }
  | { ok: false; problem: PrepareProblem; detail?: string };

const fail = (problem: PrepareProblem, detail?: string): PrepareResult =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** PostgREST learns about new tables a moment after the DDL: wait until the documents table answers. */
async function waitForTables(conn: Conn): Promise<boolean> {
  for (let i = 0; i < 40; i += 1) {
    const r = await request(conn, 'GET', `/rest/v1/${DOCS}?select=key&limit=1`);
    if (r.status === 200) return true;
    await sleep(500);
  }
  return false;
}

/** The journal, waiting up to `patienceMs` for the API to learn about a setup script that was just run. */
async function readJournalPatiently(conn: Conn, patienceMs: number) {
  const end = Date.now() + patienceMs;
  for (;;) {
    try {
      return await readJournal(conn);
    } catch (e) {
      if (refusalOf(e) !== 'script_missing' || Date.now() >= end) throw e;
      await sleep(500);
    }
  }
}

export async function prepareDatabase(
  rawUrl: string,
  apikey: string,
  key: string,
  adminSecret: string,
  migrations: readonly Migration[] = MIGRATION_LIST,
  patienceMs = 10_000,
): Promise<PrepareResult> {
  const n = normalizeUrl(rawUrl);
  if (!n.ok) return fail(n.problem);
  const conn: Conn = { base: n.url, apikey, key };
  try {
    const applied = await readJournalPatiently(conn, patienceMs);
    const bad = await checkJournal(applied, migrations);
    if (bad) return fail(bad);
    const recorded: string[] = [];
    for (const m of migrations) {
      if (applied.has(m.id)) continue;
      const r = await applyMigration(conn, adminSecret, m);
      if (!r.ok) return fail(r.reason);
      if (r.applied) recorded.push(m.id);
    }
    if (recorded.length > 0 && !(await waitForTables(conn))) return fail('failed', 'tables not visible yet');
    return { ok: true, url: conn.base, from: applied.size, to: migrations.length, applied: recorded };
  } catch (e) {
    if (e instanceof NetworkError) return fail('unreachable', e.message);
    const refused = refusalOf(e);
    if (refused) return fail(refused);
    if (e instanceof SupabaseError) return fail('failed', e.detail);
    return fail('failed', e instanceof Error ? e.message : undefined);
  }
}
