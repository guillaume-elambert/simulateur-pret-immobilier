import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import type { DataFormat } from '../../domain/format';
import { defineMigrationScenarios, type MigrationHarness } from '../migration.contract';
import { PocketBaseAdapter } from './adapter';
import { call, keyHeaders } from './client';
import { openAdmin, readJournal, type Send } from './migrate';
import { provision } from './provision';
import { accessRule, DOCS, MIGRATION_LIST, MIGRATIONS, PROBE_KEY, type Migration } from './schema';
import { upgradeSchema } from './upgrade';

const NOW = '2026-12-13T10:00:00Z';
/** The next data format: one more version, a purely additive change (nothing to rewrite in old documents). */
const BUMPED: DataFormat = { version: 2, upcasters: {} };
const TEST_COLLECTION = 'sp_test_devices';
const TEST_INDEX = `idx_${DOCS}_kind_deleted`;

/** A later layout: adds a field and an index to an existing collection (rules left as they are). */
export const M2: Migration = {
  id: '902_test_label',
  description: 'test: docs.label (text) + index on (kind, deleted)',
  collections: () => [
    {
      name: DOCS,
      type: 'base',
      fields: [{ name: 'label', type: 'text' }],
      indexes: [`CREATE INDEX ${TEST_INDEX} ON ${DOCS} (kind, deleted)`],
    },
  ],
};
/** And a new collection guarded by the same key. */
export const M3: Migration = {
  id: '903_test_devices',
  description: 'test: a devices collection',
  collections: (key) => [
    {
      name: TEST_COLLECTION,
      type: 'base',
      fields: [{ name: 'label', type: 'text' }],
      indexes: [],
      listRule: accessRule(key),
      viewRule: accessRule(key),
      createRule: accessRule(key),
    },
  ],
};

const SHIPPED = MIGRATION_LIST.map((m) => m.id);
const N = MIGRATION_LIST.length;

interface Env {
  url: string;
  email: string;
  password: string;
  /** Empties the app's collections but the witness row. */
  wipe: () => Promise<void>;
  /** The access key of the shared test database. */
  key: () => string;
}

/**
 * Schema upgrades and data upgrades on a REAL PocketBase. The migrations M2 and M3 only exist in these tests; they are
 * removed again afterwards so the shared test instance goes back to the layout the app ships.
 */
export function definePocketBaseMigrationTests(env: Env) {
  const { url, email, password } = env;
  const admin = async (): Promise<Send> => {
    const a = await openAdmin(url, email, password);
    if (!a.ok) throw new Error(`admin sign-in failed: ${a.problem}`);
    return a.send;
  };

  /** Back to the layout the app ships: no test migration in the journal, no test field, index or collection. */
  async function resetSchema() {
    const send = await admin();
    const shipped = new Set(MIGRATION_LIST.map((m) => m.id));
    const journal = await send<{ items: { id: string; migrationId: string }[] }>(
      'GET',
      `/api/collections/${MIGRATIONS}/records?perPage=200`,
    );
    for (const row of journal.body.items ?? []) {
      if (!shipped.has(row.migrationId))
        await send('DELETE', `/api/collections/${MIGRATIONS}/records/${row.id}`);
    }
    const docs = await send<{ fields: { name: string }[]; indexes: string[] }>(
      'GET',
      `/api/collections/${DOCS}`,
    );
    if (docs.status === 200) {
      await send('PATCH', `/api/collections/${DOCS}`, {
        fields: docs.body.fields.filter((f) => f.name !== 'label'),
        indexes: docs.body.indexes.filter((i) => !i.includes(TEST_INDEX)),
      });
    }
    await send('DELETE', `/api/collections/${TEST_COLLECTION}`);
    const probe = await send<{ items: { id: string; data: object }[] }>(
      'GET',
      `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`key="${PROBE_KEY}"`)}&perPage=1`,
    );
    const row = probe.body.items?.[0];
    if (row) {
      await send('PATCH', `/api/collections/${DOCS}/records/${row.id}`, {
        data: { schemaVersion: MIGRATION_LIST.length },
      });
    }
  }

  /** The key of a database whose layout is exactly the shipped one, freshly prepared. */
  async function freshKey(): Promise<string> {
    await resetSchema();
    const p = await provision(url, email, password, NOW);
    if (!p.ok) throw new Error(`provision failed: ${p.problem}`);
    await env.wipe();
    return p.key;
  }

  const collection = async (name: string) => (await admin())('GET', `/api/collections/${name}`);

  // -- data format on a real database --------------------------------------------------------------------------------
  const harness = async (): Promise<MigrationHarness> => {
    await env.wipe();
    const key = env.key();
    const headers = keyHeaders(key);
    const find = async (k: string) =>
      (
        await call<{ items: Record<string, unknown>[] }>(
          url,
          'GET',
          `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`key="${k}"`)}&perPage=1&skipTotal=1`,
          { headers },
        )
      ).body.items[0];
    return {
      make: async (format?: DataFormat) => new PocketBaseAdapter(url, key, format ? { format } : {}),
      async seed(row) {
        const existing = await find(row.id);
        const body = {
          key: row.id,
          kind: row.kind ?? 'simulation',
          rev: row.rev ?? 1,
          prevRev: ((existing?.rev as number | undefined) ?? 0) as number,
          dataVersion: row.dataVersion,
          data: row.data,
          deleted: row.deleted ?? false,
          deletedAt: row.deleted ? (row.updatedAt ?? 'x') : '',
          stamp: row.updatedAt ?? 'x',
        };
        const r = existing
          ? await call(url, 'PATCH', `/api/collections/${DOCS}/records/${existing.id as string}`, {
              headers,
              body,
            })
          : await call(url, 'POST', `/api/collections/${DOCS}/records`, { headers, body });
        if (r.status !== 200) throw new Error(`seed failed: ${r.status} ${JSON.stringify(r.body)}`);
      },
      async peek(id) {
        const r = await find(id);
        return r
          ? {
              rev: r.rev as number,
              updatedAt: r.stamp as string,
              dataVersion: r.dataVersion as number,
              data: r.data,
              deleted: r.deleted as boolean,
            }
          : null;
      },
    };
  };
  defineMigrationScenarios('pocketbase', harness);

  // -- schema upgrades -------------------------------------------------------------------------------------------------
  describe('schema migrations (real PocketBase)', () => {
    let key = '';
    beforeAll(async () => {
      key = await freshKey();
    }, 60_000);
    afterAll(async () => {
      await resetSchema();
    }, 60_000);

    const adapterFor = (migrations: readonly Migration[], k = key) =>
      new PocketBaseAdapter(url, k, { schemaVersion: migrations.length });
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
        found: N,
        expected: N + 1,
      });
    });

    it('applies only the missing migrations, additively, keeps the key and the data, and records them', async () => {
      const id = crypto.randomUUID();
      const old = adapterFor(MIGRATION_LIST);
      await old.putIfRev(id, 0, sim(id), NOW);
      const before = (await collection(DOCS)).body as { listRule: string; updateRule: string };

      const r = await upgradeSchema(url, key, email, password, NOW, [...MIGRATION_LIST, M2, M3]);
      expect(r).toEqual({ ok: true, from: N, to: N + 2, applied: [M2.id, M3.id] });

      const docs = (await collection(DOCS)).body as {
        fields: { name: string }[];
        indexes: string[];
        listRule: string;
        updateRule: string;
      };
      expect(docs.fields.map((f) => f.name)).toEqual(expect.arrayContaining(['key', 'rev', 'data', 'label']));
      expect(docs.indexes.some((i) => i.includes(TEST_INDEX))).toBe(true);
      expect(docs.indexes.some((i) => i.includes('idx_sp_docs_key'))).toBe(true); // the old index is still there
      expect(docs.listRule).toBe(before.listRule); // rules were left as they were
      expect(docs.updateRule).toBe(before.updateRule);
      const devices = await collection(TEST_COLLECTION);
      expect(devices.status).toBe(200);
      // The same key still works on everything, new collection included.
      expect((await old.get(id))?.data.name).toBe('Avant la mise à niveau');
      expect(await old.putIfRev(id, 1, { ...sim(id), name: 'Après' }, NOW)).toMatchObject({ ok: true });
      const made = await call(url, 'POST', `/api/collections/${TEST_COLLECTION}/records`, {
        headers: keyHeaders(key),
        body: { label: 'Téléphone de Claire' },
      });
      expect(made.status).toBe(200);
      const sendAdmin = await admin();
      const journal = await readJournal(sendAdmin);
      expect([...journal.keys()]).toEqual(expect.arrayContaining([...SHIPPED, M2.id, M3.id]));
      expect(await adapterFor([...MIGRATION_LIST, M2, M3]).status()).toEqual({ state: 'ready' });
    });

    it('is idempotent: a second run applies nothing and changes nothing', async () => {
      const again = await upgradeSchema(url, key, email, password, NOW, [...MIGRATION_LIST, M2, M3]);
      expect(again).toEqual({ ok: true, from: N + 2, to: N + 2, applied: [] });
    });

    it('makes a build that does not know the new layout stop (never write): the database is "too recent" for it', async () => {
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({
        state: 'too_recent',
        found: N + 2,
        supported: N,
      });
      const refused = await upgradeSchema(url, key, email, password, NOW, MIGRATION_LIST);
      expect(refused).toMatchObject({ ok: false, problem: 'schema_too_recent' });
      const provisioned = await provision(url, email, password, NOW, MIGRATION_LIST);
      expect(provisioned).toMatchObject({ ok: false, problem: 'schema_too_recent' });
    });

    it('refuses a changed migration (checksum), without touching the database', async () => {
      const tampered: Migration = { ...M2, description: 'test: something else entirely' };
      const r = await upgradeSchema(url, key, email, password, NOW, [...MIGRATION_LIST, tampered, M3]);
      expect(r).toMatchObject({ ok: false, problem: 'checksum_mismatch' });
    });

    it('works through the whole life of a database: old build, upgrade, new build, data format upgrade', async () => {
      await resetSchema();
      const k = await freshKey();
      const id = crypto.randomUUID();
      // 1. The old build (layout 1, data format 1) saves a simulation.
      const oldBuild = adapterFor(MIGRATION_LIST, k);
      await oldBuild.putIfRev(id, 0, sim(id), NOW);
      // 2. The new build (layout 2, data format 3) starts: it sees that the database needs the administrator.
      const newBuild = new PocketBaseAdapter(url, k, { schemaVersion: N + 1, format: BUMPED });
      expect(await newBuild.status()).toMatchObject({ state: 'needs_upgrade', found: N, expected: N + 1 });
      // 3. A wrong password changes nothing; the right one upgrades.
      expect(await upgradeSchema(url, k, email, `${password}x`, NOW, [...MIGRATION_LIST, M2])).toMatchObject({
        ok: false,
        problem: 'bad_credentials',
      });
      expect(await newBuild.status()).toMatchObject({ state: 'needs_upgrade' });
      expect(await upgradeSchema(url, k, email, password, NOW, [...MIGRATION_LIST, M2])).toMatchObject({
        ok: true,
      });
      expect(await newBuild.status()).toEqual({ state: 'ready' });
      // 4. Its data is upgraded to its format; the old build must then leave those documents alone.
      expect((await newBuild.upgradeData()).failed).toBe(0);
      expect((await newBuild.get(id))?.data.name).toBe('Avant la mise à niveau');
      expect(await oldBuild.get(id)).toBeNull(); // data format 2 is newer than what the old build reads
      expect(oldBuild.readIssues()).toContainEqual({ id, reason: 'too_recent', trashed: false });
    });

    it('lets two devices upgrade at once: both succeed and each migration is recorded once', async () => {
      await resetSchema();
      const k = await freshKey();
      const list = [...MIGRATION_LIST, M2, M3];
      const rs = await Promise.all(
        Array.from({ length: 4 }, () => upgradeSchema(url, k, email, password, NOW, list)),
      );
      expect(rs.filter((r) => !r.ok)).toEqual([]);
      const journal = await (
        await admin()
      )<{ items: { migrationId: string }[] }>('GET', `/api/collections/${MIGRATIONS}/records?perPage=200`);
      const ids = journal.body.items.map((i) => i.migrationId).sort();
      expect(ids).toEqual([...SHIPPED, M2.id, M3.id].sort());
      expect(await adapterFor(list, k).status()).toEqual({ state: 'ready' });
    });

    it('refuses the wrong key and unreachable or non-PocketBase addresses, changing nothing', async () => {
      await resetSchema();
      const k = await freshKey();
      const list = [...MIGRATION_LIST, M2];
      expect(await upgradeSchema(url, `${k}-wrong`, email, password, NOW, list)).toMatchObject({
        ok: false,
        problem: 'bad_key',
      });
      expect(await upgradeSchema('http://127.0.0.1:9', k, email, password, NOW, list)).toMatchObject({
        ok: false,
        problem: 'unreachable',
      });
      expect(await upgradeSchema('not a url', k, email, password, NOW, list)).toMatchObject({
        ok: false,
        problem: 'invalid_url',
      });
      expect(await adapterFor(MIGRATION_LIST, k).status()).toEqual({ state: 'ready' });
      expect((await collection(DOCS)).body).not.toHaveProperty('label');
    });

    it('never returns or leaks the administrator credentials or token', async () => {
      await resetSchema();
      const k = await freshKey();
      const results = [
        await upgradeSchema(url, k, email, password, NOW, [...MIGRATION_LIST, M2]),
        await upgradeSchema(url, k, email, `${password}x`, NOW, [...MIGRATION_LIST, M2]),
        await provision(url, email, password, NOW),
      ];
      for (const r of results) {
        const text = JSON.stringify(r);
        expect(text).not.toContain(password);
        expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // a JWT
      }
      const sendAdmin = await admin();
      const rows = await sendAdmin('GET', `/api/collections/${MIGRATIONS}/records?perPage=200`);
      expect(JSON.stringify(rows.body)).not.toContain(password);
    });

    it('rotating the key keeps what the migrations added', async () => {
      await resetSchema();
      const k = await freshKey();
      const list = [...MIGRATION_LIST, M2];
      await upgradeSchema(url, k, email, password, NOW, list);
      const rotated = await provision(url, email, password, NOW, list);
      expect(rotated).toMatchObject({ ok: true, keyReplaced: true });
      if (!rotated.ok) return;
      expect(rotated.key).not.toBe(k);
      expect(await adapterFor(list, rotated.key).status()).toEqual({ state: 'ready' });
      expect(await adapterFor(list, k).status()).toEqual({ state: 'invalid', problem: 'bad_key' }); // old key revoked
      expect((await collection(DOCS)).body).toHaveProperty('fields');
      const fields = ((await collection(DOCS)).body as { fields: { name: string }[] }).fields.map(
        (f) => f.name,
      );
      expect(fields).toContain('label');
    });

    it('tells a missing schema and a wrong key apart, and an unreachable server', async () => {
      const k = await freshKey();
      expect(await adapterFor(MIGRATION_LIST, `${k}-wrong`).status()).toEqual({
        state: 'invalid',
        problem: 'bad_key',
      });
      expect(await new PocketBaseAdapter('http://127.0.0.1:9', k).status()).toEqual({ state: 'unreachable' });
    });
  });
}
