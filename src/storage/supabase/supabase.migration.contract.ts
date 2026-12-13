import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataFormat } from '../../domain/format';
import { defineMigrationScenarios, type MigrationHarness } from '../migration.contract';
import { SupabaseAdapter } from './adapter';
import { applyMigration, readJournal } from './migrate';
import { prepareDatabase } from './prepare';
import { checksumOf, DOCS, MIGRATION_LIST, type Migration } from './schema';
import { lit, psql } from './testkit';

const SHIPPED = MIGRATION_LIST.map((m) => m.id);
const N = MIGRATION_LIST.length;
const BUMPED: DataFormat = { version: 2, upcasters: {} };

/** A later layout: adds a column to an existing table. */
export const M2: Migration = {
  id: '902_test_label',
  description: 'test: docs.label',
  statements: [`alter table public.${DOCS} add column label text`],
};
/** And a new table. */
export const M3: Migration = {
  id: '903_test_devices',
  description: 'test: a devices table',
  statements: [
    `create table public.sp_test_devices (id bigint generated always as identity primary key, label text)`,
  ],
};
/** Its second statement fails: the first must be undone with it. */
export const BROKEN: Migration = {
  id: '902_test_broken',
  description: 'test: creates a table, then fails',
  statements: [
    `create table public.sp_test_half (a text)`,
    `alter table public.sp_test_nowhere add column x text`,
  ],
};

interface Env {
  url: string;
  apikey: string;
  dbUrl: string;
  /** The access key and administration secret the stack was set up with. */
  key: () => string;
  admin: string;
  /** Runs the setup script again with these secrets (replaces the previous ones). */
  setup: (key: string, admin: string) => Promise<void>;
  wipe: () => Promise<void>;
}

export function defineSupabaseMigrationTests(env: Env) {
  const { url, apikey, dbUrl, admin } = env;
  const sql = (s: string) => psql(dbUrl, s);
  const conn = () => ({ base: url, apikey, key: env.key() });
  const exists = (t: string) => sql(`select to_regclass('public.${t}') is not null`).trim() === 't';
  const columns = () =>
    sql(`select column_name from information_schema.columns where table_name = '${DOCS}'`).split('\n');
  const journal = () =>
    sql(`select id from private.migrations order by id`).trim().split('\n').filter(Boolean);

  function resetSchema() {
    sql(`delete from private.migrations where id not in (${SHIPPED.map((i) => `'${i}'`).join(', ')});
         drop table if exists public.sp_test_devices, public.sp_test_half;
         alter table public.${DOCS} drop column if exists label;
         update private.app_config set failures = 0 where id = 1;`);
  }
  const prep = (migrations: readonly Migration[], secret = admin, key = env.key()) =>
    prepareDatabase(url, apikey, key, secret, migrations);

  const harness = async (): Promise<MigrationHarness> => {
    await env.wipe();
    const one = (id: string, kind: string) =>
      sql(
        `select row_to_json(t) from (select rev, stamp, data_version, data, deleted from public.${DOCS}
         where key = ${lit(id)} and kind = ${lit(kind)}) t`,
      ).trim();
    return {
      make: async (format?: DataFormat) =>
        new SupabaseAdapter(url, apikey, env.key(), format ? { format } : {}),
      async seed(row) {
        sql(`insert into public.${DOCS} (key, kind, rev, data_version, data, deleted, deleted_at, stamp)
             values (${lit(row.id)}, ${lit(row.kind ?? 'simulation')}, ${row.rev ?? 1}, ${row.dataVersion},
               $q$${JSON.stringify(row.data)}$q$::jsonb, ${row.deleted ? 'true' : 'false'},
               ${lit(row.deleted ? (row.updatedAt ?? 'x') : '')}, ${lit(row.updatedAt ?? 'x')})
             on conflict (key) do update set kind = excluded.kind, rev = excluded.rev,
               data_version = excluded.data_version, data = excluded.data, deleted = excluded.deleted,
               deleted_at = excluded.deleted_at, stamp = excluded.stamp`);
      },
      async peek(id, kind = 'simulation') {
        const r = one(id, kind);
        if (!r) return null;
        const o = JSON.parse(r) as {
          rev: number;
          stamp: string;
          data_version: number;
          data: unknown;
          deleted: boolean;
        };
        return {
          rev: o.rev,
          updatedAt: o.stamp,
          dataVersion: o.data_version,
          data: o.data,
          deleted: o.deleted,
        };
      },
    };
  };
  defineMigrationScenarios('supabase', harness);

  describe('layout migrations (real Supabase)', () => {
    beforeAll(async () => {
      resetSchema();
      await env.wipe();
    }, 60_000);
    afterAll(resetSchema, 60_000);

    const adapterFor = (migrations: readonly Migration[], key = env.key()) =>
      new SupabaseAdapter(url, apikey, key, { migrations });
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

    it('applies only the missing migrations, additively, keeps the data, and records them', async () => {
      const id = crypto.randomUUID();
      const old = adapterFor(MIGRATION_LIST);
      await old.putIfRev(id, 0, sim(id), 'x');
      const r = await prep([...MIGRATION_LIST, M2, M3]);
      expect(r).toEqual({ ok: true, url, from: N, to: N + 2, applied: [M2.id, M3.id] });
      expect(columns()).toContain('label');
      expect(exists('sp_test_devices')).toBe(true);
      expect((await old.get(id))?.data.name).toBe('Avant la mise à niveau');
      expect(await old.putIfRev(id, 1, { ...sim(id), name: 'Après' }, 'x')).toMatchObject({ ok: true });
      expect(journal()).toEqual([...SHIPPED, M2.id, M3.id].sort());
      expect(await adapterFor([...MIGRATION_LIST, M2, M3]).status()).toEqual({ state: 'ready' });
    });

    it('is idempotent: a second run applies nothing and changes nothing', async () => {
      expect(await prep([...MIGRATION_LIST, M2, M3])).toEqual({
        ok: true,
        url,
        from: N + 2,
        to: N + 2,
        applied: [],
      });
    });

    it('makes a build that does not know the new layout stop: the database is "too recent" for it', async () => {
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({
        state: 'too_recent',
        found: N + 2,
        supported: N,
      });
      expect(await prep(MIGRATION_LIST)).toMatchObject({ ok: false, problem: 'schema_too_recent' });
    });

    it('refuses a changed migration (description or SQL), without touching the database', async () => {
      const tampered: Migration = { ...M2, description: 'test: something else entirely' };
      expect(await prep([...MIGRATION_LIST, tampered, M3])).toMatchObject({
        ok: false,
        problem: 'checksum_mismatch',
      });
      const sneaky: Migration = { ...M2, statements: [...M2.statements, 'drop table public.sp_docs'] };
      expect(await checksumOf(sneaky)).not.toBe(await checksumOf(M2));
      expect(await prep([...MIGRATION_LIST, sneaky, M3])).toMatchObject({
        ok: false,
        problem: 'checksum_mismatch',
      });
      expect(exists(DOCS)).toBe(true);
    });

    it('works through the whole life of a database: old build, upgrade, new build, data format upgrade', async () => {
      resetSchema();
      await env.wipe();
      const id = crypto.randomUUID();
      const oldBuild = adapterFor(MIGRATION_LIST);
      await oldBuild.putIfRev(id, 0, sim(id), 'x');
      const newBuild = new SupabaseAdapter(url, apikey, env.key(), {
        migrations: [...MIGRATION_LIST, M2],
        format: BUMPED,
      });
      expect(await newBuild.status()).toMatchObject({ state: 'needs_upgrade', found: N, expected: N + 1 });
      // A wrong secret changes nothing; the right one upgrades.
      expect(await prep([...MIGRATION_LIST, M2], `${admin}x`)).toMatchObject({
        ok: false,
        problem: 'bad_admin',
      });
      expect(await newBuild.status()).toMatchObject({ state: 'needs_upgrade' });
      expect(await prep([...MIGRATION_LIST, M2])).toMatchObject({ ok: true });
      expect(await newBuild.status()).toEqual({ state: 'ready' });
      expect((await newBuild.upgradeData()).failed).toBe(0);
      expect((await newBuild.get(id))?.data.name).toBe('Avant la mise à niveau');
      expect(await oldBuild.get(id)).toBeNull();
      expect(oldBuild.readIssues()).toContainEqual({ id, reason: 'too_recent', trashed: false });
    });

    it('lets several devices upgrade at once: all succeed and each migration is recorded once', async () => {
      resetSchema();
      const list = [...MIGRATION_LIST, M2, M3];
      const rs = await Promise.all(Array.from({ length: 4 }, () => prep(list)));
      expect(rs.filter((r) => !r.ok)).toEqual([]);
      expect(rs.flatMap((r) => (r.ok ? r.applied : [])).sort()).toEqual([M2.id, M3.id]);
      expect(journal()).toEqual([...SHIPPED, M2.id, M3.id].sort());
      expect(await adapterFor(list).status()).toEqual({ state: 'ready' });
    });

    it('undoes a migration that fails halfway, whole: nothing of it stays and it is not in the journal', async () => {
      resetSchema();
      const r = await prep([...MIGRATION_LIST, BROKEN]);
      expect(r).toMatchObject({ ok: false, problem: 'failed' });
      expect(exists('sp_test_half')).toBe(false);
      expect(journal()).toEqual(SHIPPED);
      expect(await adapterFor(MIGRATION_LIST).status()).toEqual({ state: 'ready' });
    });

    it('refuses a wrong administration secret, locks after 10 failures, and the setup script unlocks', async () => {
      resetSchema();
      const list = [...MIGRATION_LIST, M2];
      for (let i = 0; i < 10; i += 1) {
        expect(await prep(list, `wrong-${i}`)).toMatchObject({ ok: false, problem: 'bad_admin' });
      }
      expect(await prep(list, admin)).toMatchObject({ ok: false, problem: 'locked' }); // even the right one
      expect(columns()).not.toContain('label');
      // Running the setup script again (the owner's action) resets the counter.
      await env.setup(env.key(), admin);
      expect(await prep(list, admin)).toMatchObject({ ok: true });
      resetSchema();
    });

    it('needs the access key as well: without it the functions refuse, even with the right secret', async () => {
      resetSchema();
      expect(await prep([...MIGRATION_LIST, M2], admin, 'not-the-key')).toMatchObject({
        ok: false,
        problem: 'bad_key',
      });
      expect(columns()).not.toContain('label');
    });

    it('tells a wrong access key from an unreachable project', async () => {
      expect(await adapterFor(MIGRATION_LIST, 'not-the-key').status()).toEqual({
        state: 'invalid',
        problem: 'bad_key',
      });
      expect(await new SupabaseAdapter('http://127.0.0.1:9', apikey, env.key()).status()).toEqual({
        state: 'unreachable',
      });
    });

    it('never returns, stores or journals the secrets', async () => {
      resetSchema();
      const results = [await prep([...MIGRATION_LIST, M2]), await prep(MIGRATION_LIST, `${admin}x`)];
      for (const r of results) {
        expect(JSON.stringify(r)).not.toContain(admin);
        expect(JSON.stringify(r)).not.toContain(env.key());
      }
      const stored = sql(`select coalesce(string_agg(t::text, ' '), '') from (
        select id, checksum from private.migrations union all select key_hash, admin_hash from private.app_config) t`);
      expect(stored).not.toContain(admin);
      expect(stored).not.toContain(env.key());
      expect(await readJournal(conn())).toBeInstanceOf(Map);
      expect(await applyMigration(conn(), `${admin}x`, M3)).toEqual({ ok: false, reason: 'bad_admin' });
    });
  });
}
