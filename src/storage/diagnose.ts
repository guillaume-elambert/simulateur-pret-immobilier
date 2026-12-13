import type { Connection } from './connection';
import { diagnose as diagnoseLibsql } from './libsql/diagnose';
import { diagnose as diagnosePocketBase } from './pocketbase/diagnose';
import { diagnose as diagnoseSupabase } from './supabase/diagnose';

/** The connection test of whichever engine `c` names: `ok`, or the problem code the interface explains. */
export async function diagnoseConnection(
  c: Connection,
): Promise<{ ok: true; url: string } | { ok: false; problem: string; detail?: string }> {
  const d =
    c.engine === 'libsql'
      ? await diagnoseLibsql(c.url, c.key)
      : c.engine === 'supabase'
        ? await diagnoseSupabase(c.url, c.apikey, c.key)
        : await diagnosePocketBase(c.url, c.key);
  return d.ok
    ? { ok: true, url: d.url }
    : { ok: false, problem: d.problem, ...(d.detail ? { detail: d.detail } : {}) };
}
