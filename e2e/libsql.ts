import type { BrowserContext, Page } from '@playwright/test';
import { execute, transaction, type Conn } from '../src/storage/libsql/client';
import { prepareDatabase } from '../src/storage/libsql/prepare';
import { DOCS, MIGRATIONS, REVISIONS } from '../src/storage/libsql/schema';

/** The throw-away sqld of the libSQL scenarios (same variables as the adapter contract tests). */
export const LS = {
  url: process.env.LIBSQL_URL ?? '',
  token: process.env.LIBSQL_TOKEN ?? '',
  tokenRo: process.env.LIBSQL_TOKEN_RO ?? '',
};
export const hasLibsql = LS.url !== '';
export const CONNECTION_KEY = 'simulateur-pret-immobilier:connection';

const conn: Conn = { base: LS.url, token: LS.token };
const sql = (s: string, args: (string | number | null)[] = []) => execute(conn, { sql: s, args });

/** A prepared database with nothing in it, whatever an earlier scenario did to it. */
export async function freshDatabase(): Promise<void> {
  await transaction(
    conn,
    [REVISIONS, DOCS, MIGRATIONS].map((t) => ({ sql: `DROP TABLE IF EXISTS ${t}` })),
  );
  const p = await prepareDatabase(LS.url, LS.token, new Date().toISOString());
  if (!p.ok) throw new Error(`prepare failed: ${p.problem} ${p.detail ?? ''}`);
}

/** The documents of the database as stored. */
export async function rawDocs(kind: string = 'simulation') {
  const r = await sql(`SELECT * FROM ${DOCS} WHERE kind = ? ORDER BY seq`, [kind]);
  return r.rows.map((row) => ({
    key: String(row.key),
    rev: Number(row.rev),
    dataVersion: Number(row.data_version),
    deleted: Number(row.deleted) === 1,
    data: JSON.parse(String(row.data)) as Record<string, unknown>,
  }));
}

/** Writes a row exactly as given (an older, newer or broken build would have). */
export async function seedRawDoc(row: { id: string; dataVersion: number; data: unknown }) {
  await sql(
    `INSERT INTO ${DOCS} (key, kind, rev, data_version, data, deleted, deleted_at, stamp)
     VALUES (?, 'simulation', 1, ?, ?, 0, '', 'seeded')`,
    [row.id, row.dataVersion, JSON.stringify(row.data)],
  );
}

/** How many journal rows (history) the database still holds for a document: none once it is deleted for good. */
export async function historyRows(id: string): Promise<number> {
  const r = await sql(`SELECT COUNT(*) AS n FROM ${REVISIONS} WHERE doc_id = ? AND rev > 0`, [id]);
  return Number(r.rows[0]?.n);
}

export async function journalIds(): Promise<string[]> {
  const r = await sql(`SELECT migration_id FROM ${MIGRATIONS} ORDER BY migration_id`);
  return r.rows.map((x) => String(x.migration_id));
}

/** The layout of a database that has a journal but no migration applied yet: the app must upgrade it by itself. */
export async function layoutNotAppliedYet(): Promise<void> {
  await transaction(conn, [
    { sql: `DROP TABLE ${REVISIONS}` },
    { sql: `DROP TABLE ${DOCS}` },
    { sql: `DELETE FROM ${MIGRATIONS}` },
  ]);
}

/** The journal of a database prepared by a newer build: it knows a migration this build does not. */
export async function addUnknownMigration(id = '999_from_the_future') {
  await sql(`INSERT INTO ${MIGRATIONS} (migration_id, checksum, applied_at) VALUES (?, 'x', 'x')`, [id]);
}
export async function removeMigration(id = '999_from_the_future') {
  await sql(`DELETE FROM ${MIGRATIONS} WHERE migration_id = ?`, [id]);
}

/** Makes this context start already connected to the database (a paired device): once, not at every page load. */
export async function connectContext(context: BrowserContext, token: string = LS.token) {
  await context.addInitScript(
    ([storageKey, value]) => {
      if (localStorage.getItem('e2e:seeded')) return;
      localStorage.setItem('e2e:seeded', '1');
      localStorage.setItem(storageKey!, value!);
    },
    [CONNECTION_KEY, JSON.stringify({ engine: 'libsql', url: LS.url, key: token })],
  );
}

export const savedConnection = (page: Page) =>
  page.evaluate(
    (k) =>
      JSON.parse(localStorage.getItem(k) ?? 'null') as { engine: string; url: string; key: string } | null,
    CONNECTION_KEY,
  );
