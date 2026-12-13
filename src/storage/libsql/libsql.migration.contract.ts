import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataFormat } from '../../domain/format';
import { defineMigrationScenarios, type MigrationHarness } from '../migration.contract';
import { LibsqlAdapter } from './adapter';
import { execute, transaction, type Conn } from './client';
import { checksumOf, readJournal } from './migrate';
import { prepareDatabase } from './prepare';
import { DOCS, MIGRATION_LIST, MIGRATIONS, REVISIONS, type Migration } from './schema';

const NOW = '2026-12-13T10:00:00Z';
/** The next data format: one more version, a purely additive change (nothing to rewrite in old documents). */
const BUMPED: DataFormat = { version: 2, upcasters: {} };
const TEST_TABLE = 'sp_test_devices';
const TEST_INDEX = `idx_${DOCS}_label`;

/** A later layout: adds a column and an index to an existing table. */
export const M2: Migration = {
  id: '002_test_label',
  description: 'test: docs.label (text) + index on it',
  statements: [`ALTER TABLE ${DOCS} ADD COLUMN label TEXT`, `CREATE INDEX ${TEST_INDEX} ON ${DOCS} (label)`],
};
/** And a new table. */
export const M3: Migration = {
  id: '003_test_devices',
  description: 'test: a devices table',
  statements: [`CREATE TABLE ${TEST_TABLE} (id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL)`],
};
/** A migration whose second statement fails: the first one must be undone with it. */
export const BROKEN: Migration = {
  id: '002_test_broken',
  description: 'test: creates a table, then fails',
  statements: [`CREATE TABLE sp_test_half (a TEXT)`, `ALTER TABLE sp_test_nowhere ADD COLUMN x TEXT`],
};

interface Env {
  url: string;
  /** Read-write token. */
  token: string;
  /** Read-only token (absent: the scenarios that need it are skipped). */
  tokenRo: string | undefined;
  /** Empties the app's tables. */
  wipe: () => Promise<void>;
}

/**
 * Layout upgrades and data upgrades on a REAL sqld. The migrations M2, M3 and BROKEN only exist in these tests; they
 * are removed again afterwards so the shared test instance goes back to the layout the app ships.
 */
export function defineLibsqlMigrationTests(env: Env) {
  const { url, token } = env;
  const conn: Conn = { base: url, token };
  const sql = (s: string, args: (string | number | null)[] = []) => execute(conn, { sql: s, args });
  const names = async (q: string) => (await sql(q)).rows.map((r) => String(r.name));
  const columns = () => names(`SELECT name FROM pragma_table_info('${DOCS}')`);
  const objects = () =>
    names(`SELECT name FROM sqlite_master WHERE name LIKE '%sp\\_%' ESCAPE '\\'`);
  const journalIds = async () => [...((await readJournal(conn)) ?? new Map()).keys()].sort();

  /** Back to the layout the app ships: no test migration in the journal, no test column, index or table. */
  async function resetSchema() {
    await transaction(conn, [
      { sql: `DELETE FROM ${MIGRATIONS} WHERE migration_id <> ?`, args: [MIGRATION_LIST[0]!.id] },
      { sql: `DROP INDEX IF EXISTS ${TEST_INDEX}` },
      { sql: `DROP TABLE IF EXISTS ${TEST_TABLE}` },
      { sql: `DROP TABLE IF EXISTS sp_test_half` },
    ]);
    if ((await columns()).includes('label')) await sql(`ALTER TABLE ${DOCS} DROP COLUMN label`);
  }

  /** Drops every table of the app, as on a database that was never prepared. */
  const dropAll = async () => {
    await transaction(
      conn,
      [REVISIONS, DOCS, MIGRATIONS].map((t) => ({ sql: `DROP TABLE IF EXISTS ${t}` })),
    );
  };

  /** A database whose layout is exactly the shipped one, freshly prepared and empty. */
  async function freshDatabase() {
    await resetSchema();
    const p = await prepareDatabase(url, token, NOW);
    if (!p.ok) throw new Error(`prepare failed: ${p.problem} ${p.detail ?? ''}`);
    await env.wipe();
  }

  // -- data format on a real database --------------------------------------------------------------------------------
  const harness = async (): Promise<MigrationHarness> => {
    await env.wipe();
    const find = async (k: string, kind: string) =>
      (await sql(`SELECT * FROM ${DOCS} WHERE key = ? AND kind = ?`, [k, kind])).rows[0];
    return {
      make: async (format?: DataFormat) => new LibsqlAdapter(url, token, format ? { format } : {}),
      async seed(row) {
        await sql(
          `INSERT INTO ${DOCS} (key, kind, rev, data_version, data, deleted, deleted_at, stamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, rev = excluded.rev,
             data_version = excluded.data_version, data = excluded.data, deleted = excluded.deleted,
             deleted_at = excluded.deleted_at, stamp = excluded.stamp`,
          [
            row.id,
            row.kind ?? 'simulation',
            row.rev ?? 1,
            row.dataVersion,
            JSON.stringify(row.data),
            row.deleted ? 1 : 0,
            row.deleted ? (row.updatedAt ?? 'x') : '',
            row.updatedAt ?? 'x',
          ],
        );
      },
      async peek(id, kind = 'simulation') {
        const r = await find(id, kind);
        return r
          ? {
              rev: Number(r.rev),
              updatedAt: String(r.stamp),
              dataVersion: Number(r.data_version),
              data: JSON.parse(String(r.data)) as unknown,
              deleted: Number(r.deleted) === 1,
            }
          : null;
      },
    };
  };
  defineMigrationScenarios('libsql', harness);

  // -- layout upgrades -------------------------------------------------------------------------------------------------
  describe('layout migrations (real sqld)', () => {
    beforeAll(freshDatabase, 60_000);
    afterAll(resetSchema, 60_000);

    const adapterFor = (migrations: readonly Migration[], tok = token) =>
      new LibsqlAdapter(url, tok, { migrations });
    const sim = (id: string) => ({
      id,
      name: 'Avant la mise à niveau',
      usage: 'primary' as const,
      propertyType: 'apartment' as const,
      acquisition: 'existing' as const,
      priceCents: 1,
      worksCents: 0,
      contributionCents: 0,
      loans: [],
    });

    it('is ready at the shipped layout and asks for an upgrade when the app expects a later one', async () => {
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({ state: 'ready' });
      expect(await adapterFor([...MIGRATION_LIST, M2]).status()).toEqual({
        state: 'needs_upgrade',
        found: 1,
        expected: 2,
      });
    });

    it('applies only the missing migrations, additively, keeps the data, and records them', async () => {
      const id = crypto.randomUUID();
      const old = adapterFor(MIGRATION_LIST);
      await old.putIfRev(id, 0, sim(id), NOW);

      const r = await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, M2, M3]);
      expect(r).toEqual({ ok: true, url, from: 1, to: 3, applied: [M2.id, M3.id] });

      expect(await columns()).toEqual(expect.arrayContaining(['key', 'rev', 'data', 'label']));
      expect(await objects()).toEqual(
        expect.arrayContaining([TEST_INDEX, TEST_TABLE, `idx_${DOCS}_kind_deleted`]),
      );
      // The build that predates the migrations keeps reading and writing as before.
      expect((await old.get(id))?.data.name).toBe('Avant la mise à niveau');
      expect(await old.putIfRev(id, 1, { ...sim(id), name: 'Après' }, NOW)).toMatchObject({ ok: true });
      expect(
        (await sql(`INSERT INTO ${TEST_TABLE} (label) VALUES (?)`, ['Téléphone de Claire'])).changes,
      ).toBe(1);
      expect(await journalIds()).toEqual([MIGRATION_LIST[0]!.id, M2.id, M3.id].sort());
      expect(await adapterFor([...MIGRATION_LIST, M2, M3]).status()).toEqual({ state: 'ready' });
    });

    it('is idempotent: a second run applies nothing and changes nothing', async () => {
      const again = await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, M2, M3]);
      expect(again).toEqual({ ok: true, url, from: 3, to: 3, applied: [] });
    });

    it('makes a build that does not know the new layout stop (never write): the database is "too recent" for it', async () => {
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({
        state: 'too_recent',
        found: 3,
        supported: 1,
      });
      expect(await prepareDatabase(url, token, NOW, MIGRATION_LIST)).toMatchObject({
        ok: false,
        problem: 'schema_too_recent',
      });
    });

    it('refuses a changed migration (checksum), without touching the database', async () => {
      const tampered: Migration = { ...M2, description: 'test: something else entirely' };
      expect(await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, tampered, M3])).toMatchObject({
        ok: false,
        problem: 'checksum_mismatch',
      });
      // The SQL counts too, not only the description.
      const sneaky: Migration = { ...M2, statements: [...M2.statements, 'DROP TABLE sp_docs'] };
      expect(await checksumOf(sneaky)).not.toBe(await checksumOf(M2));
      expect(await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, sneaky, M3])).toMatchObject({
        ok: false,
        problem: 'checksum_mismatch',
      });
      expect(await objects()).toContain(DOCS);
    });

    it('works through the whole life of a database: old build, upgrade, new build, data format upgrade', async () => {
      await freshDatabase();
      const id = crypto.randomUUID();
      // 1. The old build (layout 1, data format 1) saves a simulation.
      const oldBuild = adapterFor(MIGRATION_LIST);
      await oldBuild.putIfRev(id, 0, sim(id), NOW);
      // 2. The new build (layout 2, data format 2) starts: it sees that the layout is older.
      const newBuild = new LibsqlAdapter(url, token, { migrations: [...MIGRATION_LIST, M2], format: BUMPED });
      expect(await newBuild.status()).toMatchObject({ state: 'needs_upgrade', found: 1, expected: 2 });
      // 3. It upgrades the layout with its own token: nobody is asked for anything.
      expect(await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, M2])).toMatchObject({ ok: true });
      expect(await newBuild.status()).toEqual({ state: 'ready' });
      // 4. Its data is upgraded to its format; the old build must then leave those documents alone.
      expect((await newBuild.upgradeData()).failed).toBe(0);
      expect((await newBuild.get(id))?.data.name).toBe('Avant la mise à niveau');
      expect(await oldBuild.get(id)).toBeNull(); // data format 2 is newer than what the old build reads
      expect(oldBuild.readIssues()).toContainEqual({ id, reason: 'too_recent', trashed: false });
    });

    it('lets several devices upgrade at once: all succeed and each migration is recorded once', async () => {
      await freshDatabase();
      const list = [...MIGRATION_LIST, M2, M3];
      const rs = await Promise.all(Array.from({ length: 4 }, () => prepareDatabase(url, token, NOW, list)));
      expect(rs.filter((r) => !r.ok)).toEqual([]);
      expect(rs.flatMap((r) => (r.ok ? r.applied : [])).sort()).toEqual([M2.id, M3.id]); // each recorded by ONE client
      expect(await journalIds()).toEqual([MIGRATION_LIST[0]!.id, M2.id, M3.id].sort());
      expect((await columns()).filter((c) => c === 'label')).toHaveLength(1);
      expect(await adapterFor(list).status()).toEqual({ state: 'ready' });
    });

    it('undoes a migration that fails halfway, whole: nothing of it stays and it is not in the journal', async () => {
      await freshDatabase();
      const r = await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, BROKEN]);
      expect(r).toMatchObject({ ok: false, problem: 'failed' });
      expect(await objects()).not.toContain('sp_test_half'); // the first statement was undone with the second
      expect(await journalIds()).toEqual([MIGRATION_LIST[0]!.id]);
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({ state: 'ready' });
    });

    it('prepares a database that was never prepared, and says so before', async () => {
      await dropAll();
      const empty = adapterFor(MIGRATION_LIST);
      expect(await empty.status()).toEqual({ state: 'invalid', problem: 'schema_missing' });
      expect(await prepareDatabase(url, token, NOW)).toEqual({
        ok: true,
        url,
        from: 0,
        to: 1,
        applied: [MIGRATION_LIST[0]!.id],
      });
      expect(await empty.status()).toEqual({ state: 'ready' });
      const id = crypto.randomUUID();
      expect(await empty.putIfRev(id, 0, sim(id), NOW)).toEqual({ ok: true, rev: 1 });
    });

    it('refuses a wrong token, a read-only token and addresses that are not libSQL, changing nothing', async () => {
      await freshDatabase();
      const list = [...MIGRATION_LIST, M2];
      const wrong = `${token.slice(0, -6)}AAAAAA`;
      expect(await prepareDatabase(url, wrong, NOW, list)).toMatchObject({ ok: false, problem: 'bad_key' });
      expect(await prepareDatabase(url, '', NOW, list)).toMatchObject({ ok: false, problem: 'bad_key' });
      if (env.tokenRo) {
        expect(await prepareDatabase(url, env.tokenRo, NOW, list)).toMatchObject({
          ok: false,
          problem: 'read_only',
        });
      }
      expect(await prepareDatabase('http://127.0.0.1:9', token, NOW, list)).toMatchObject({
        ok: false,
        problem: 'unreachable',
      });
      expect(await prepareDatabase(`${url}/not-libsql`, token, NOW, list)).toMatchObject({
        ok: false,
        problem: 'not_libsql',
      });
      expect(await prepareDatabase('not a url', token, NOW, list)).toMatchObject({
        ok: false,
        problem: 'invalid_url',
      });
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({ state: 'ready' });
      expect(await columns()).not.toContain('label');
    });

    it('tells a wrong token, a missing layout and an unreachable server apart', async () => {
      await freshDatabase();
      const wrong = `${token.slice(0, -6)}AAAAAA`;
      expect(await adapterFor(MIGRATION_LIST, wrong).status()).toEqual({
        state: 'invalid',
        problem: 'bad_key',
      });
      expect(await new LibsqlAdapter('http://127.0.0.1:9', token).status()).toEqual({ state: 'unreachable' });
    });

    it('never returns, stores or journals the token', async () => {
      await freshDatabase();
      const results = [
        await prepareDatabase(url, token, NOW, [...MIGRATION_LIST, M2]),
        await prepareDatabase(url, `${token.slice(0, -6)}AAAAAA`, NOW),
      ];
      for (const r of results) expect(JSON.stringify(r)).not.toContain(token);
      const stored = JSON.stringify([
        ...(await sql(`SELECT * FROM ${MIGRATIONS}`)).rows,
        ...(await sql(`SELECT * FROM ${DOCS}`)).rows,
        ...(await sql(`SELECT * FROM ${REVISIONS}`)).rows,
      ]);
      expect(stored).not.toContain(token);
      expect(stored).not.toContain(token.split('.')[2]!); // nor its signature
    });
  });
}
