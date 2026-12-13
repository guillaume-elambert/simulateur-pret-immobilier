import { checksumOf, type Migration } from './schema';
import { errorOf, request, type Conn } from './client';

/** Applied migrations (id → checksum), read with the access key. Throws `SupabaseError` when the database refuses. */
export async function readJournal(conn: Conn): Promise<Map<string, string>> {
  const r = await request<{ migrations: { id: string; checksum: string }[] }>(
    conn,
    'POST',
    '/rest/v1/rpc/app_schema_version',
    { body: {} },
  );
  if (r.status !== 200) throw errorOf(r);
  return new Map(r.body.migrations.map((m) => [m.id, m.checksum]));
}

/** A journal that knows a migration this build does not, or whose checksum differs: leave the database alone. */
export async function checkJournal(
  applied: ReadonlyMap<string, string>,
  migrations: readonly Migration[],
): Promise<'schema_too_recent' | 'checksum_mismatch' | null> {
  const known = new Set(migrations.map((m) => m.id));
  if ([...applied.keys()].some((id) => !known.has(id))) return 'schema_too_recent';
  for (const m of migrations) {
    const sum = applied.get(m.id);
    if (sum !== undefined && sum !== (await checksumOf(m))) return 'checksum_mismatch';
  }
  return null;
}

export type ApplyResult = { ok: true; applied: boolean } | { ok: false; reason: 'bad_admin' | 'locked' };

/**
 * Applies one migration through `app_apply_migration`: the database runs the SQL and records it in ONE transaction,
 * once (a second client finds it recorded). The administration secret is sent in this call only (CLAUDE.md rule 8).
 */
export async function applyMigration(conn: Conn, adminSecret: string, m: Migration): Promise<ApplyResult> {
  const r = await request<{ ok: boolean; applied?: boolean; reason?: 'bad_admin' | 'locked' }>(
    conn,
    'POST',
    '/rest/v1/rpc/app_apply_migration',
    {
      body: {
        p_admin: adminSecret,
        p_id: m.id,
        p_checksum: await checksumOf(m),
        p_sql: m.statements.join(';\n'),
      },
    },
  );
  if (r.status !== 200) throw errorOf(r);
  if (r.body.ok) return { ok: true, applied: r.body.applied === true };
  return { ok: false, reason: r.body.reason ?? 'bad_admin' };
}
