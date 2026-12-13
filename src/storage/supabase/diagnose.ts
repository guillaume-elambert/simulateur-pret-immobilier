import type { UrlProblem } from '../url';
import { NetworkError, normalizeUrl, refusalOf, request, SupabaseError, type Conn } from './client';
import { checkJournal, readJournal } from './migrate';
import { DOCS, MIGRATION_LIST, type Migration } from './schema';

/**
 * Connection test in plain terms (SPEC §7.7). Each step rules out one cause.
 * - `unreachable` covers network down, CORS refused and mixed content blocked by the browser: `fetch` does not say which.
 * - `bad_apikey`: the gateway refuses the project's public key. `bad_key`: our functions refuse the access key.
 * - `script_missing`: the setup script was not run (or the project's API has not seen it yet).
 */
export type DiagnoseProblem =
  | UrlProblem
  | 'unreachable'
  | 'not_supabase'
  | 'bad_apikey'
  | 'bad_key'
  | 'script_missing'
  | 'schema_too_recent'
  | 'unexpected';

export type Diagnosis =
  { ok: true; url: string; schemaVersion: number } | { ok: false; problem: DiagnoseProblem; detail?: string };

const no = (problem: DiagnoseProblem, detail?: string): Diagnosis =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

export async function diagnose(
  rawUrl: string,
  apikey: string,
  key: string,
  migrations: readonly Migration[] = MIGRATION_LIST,
): Promise<Diagnosis> {
  const n = normalizeUrl(rawUrl);
  if (!n.ok) return no(n.problem);
  const conn: Conn = { base: n.url, apikey, key };
  try {
    const journal = await readJournal(conn);
    if ((await checkJournal(journal, migrations)) === 'schema_too_recent') return no('schema_too_recent');
    // Layout not applied yet: the gate upgrades it (administration secret), nothing more to check here.
    if (journal.size === 0) return { ok: true, url: conn.base, schemaVersion: 0 };
    // A write that matches nothing, to learn that the tables answer and that this key may write.
    const w = await request(conn, 'PATCH', `/rest/v1/${DOCS}?key=eq.__none__`, {
      body: { stamp: '' },
      prefer: 'return=minimal',
    });
    if (w.status >= 300) {
      const e = new SupabaseError(w.status, '', (w.body as { code?: string } | null)?.code);
      return no(refusalOf(e) ?? 'unexpected', `${w.status}`);
    }
    return { ok: true, url: conn.base, schemaVersion: journal.size };
  } catch (e) {
    if (e instanceof NetworkError) return no('unreachable');
    const refused = refusalOf(e);
    if (refused) return no(refused);
    return no('unexpected', e instanceof SupabaseError ? `${e.status} ${e.detail}` : undefined);
  }
}
