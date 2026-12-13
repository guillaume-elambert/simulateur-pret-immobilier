import { sha256Hex } from '../sha256';
import { execute, isMissingTable, LibsqlError, transaction, type Conn } from './client';
import { MIGRATIONS, type Migration } from './schema';

/**
 * What preparing a database (first connection) and upgrading it share: the journal of applied migrations, and the
 * transactional application of one migration. There is no administrator on libSQL: the access token is the only
 * credential, and it can change the layout (ADR-031), so the app prepares and upgrades with it and asks for nothing.
 */

/** What the journal stores for a migration: its id, its description and its SQL (a changed migration is detected). */
export const checksumOf = (m: Migration) =>
  sha256Hex(`${m.id}\n${m.description}\n${m.statements.join('\n')}`);

/** Applied migrations (id → checksum); null when the journal table does not exist (database never prepared). */
export async function readJournal(conn: Conn): Promise<Map<string, string> | null> {
  try {
    const r = await execute(conn, {
      sql: `SELECT migration_id, checksum FROM ${MIGRATIONS} ORDER BY migration_id`,
    });
    return new Map(r.rows.map((row) => [String(row.migration_id), String(row.checksum)]));
  } catch (e) {
    if (isMissingTable(e)) return null;
    throw e;
  }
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

/**
 * Applies one migration as ONE transaction whose first statement records it in the journal. SQLite's DDL is
 * transactional, so a failure leaves the database exactly as it was, and two clients upgrading at once cannot both
 * succeed: the journal's primary key refuses the second, whose whole transaction is undone. That one then finds the
 * migration in the journal and is done. Returns whether THIS call recorded it.
 */
export async function applyMigration(conn: Conn, m: Migration, now: string): Promise<boolean> {
  const sum = await checksumOf(m);
  const out = await transaction(conn, [
    {
      sql: `INSERT INTO ${MIGRATIONS} (migration_id, checksum, applied_at) VALUES (?, ?, ?)`,
      args: [m.id, sum, now],
    },
    ...m.statements.map((sql) => ({ sql })),
  ]);
  if (out.committed) return true;
  // Lost the race, or a real failure: look at the journal before concluding.
  if ((await readJournal(conn))?.get(m.id) === sum) return false;
  throw new LibsqlError(200, out.error?.message ?? `migration ${m.id} failed`, out.error?.code);
}
