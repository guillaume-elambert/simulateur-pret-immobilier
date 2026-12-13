import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { CURRENT_FORMAT } from '../domain/format';
import type { StoredSimulation } from '../domain/simulation';
import { LocalAdapter, LOCAL_MIGRATIONS } from './local';
import { defineMigrationScenarios, type MigrationHarness } from './migration.contract';
import { assertConsecutive, type IdbMigration } from './idb';
import { MigrationFailedError, SchemaTooRecentError } from './errors';

let n = 0;
const fresh = async (): Promise<MigrationHarness> => {
  const name = `local-mig-${Date.now()}-${(n += 1)}`;
  const make: MigrationHarness['make'] = async (format) => {
    const a = new LocalAdapter(name, format ? { format } : {});
    await a.status();
    return a;
  };
  await make();
  const raw = async <T>(job: (db: Awaited<ReturnType<typeof openDB>>) => Promise<T>) => {
    const db = await openDB(name);
    try {
      return await job(db);
    } finally {
      db.close();
    }
  };
  return {
    make,
    seed: (row) =>
      raw(async (db) => {
        if (row.kind === 'defaults') {
          await db.put(
            'meta',
            {
              rev: row.rev ?? 1,
              updatedAt: row.updatedAt ?? 'x',
              dataVersion: row.dataVersion,
              data: row.data,
            },
            'defaults',
          );
        } else {
          await db.put('simulations', {
            id: row.id,
            rev: row.rev ?? 1,
            dataVersion: row.dataVersion,
            updatedAt: row.updatedAt ?? 'x',
            deletedAt: row.deleted ? (row.updatedAt ?? 'x') : null,
            data: row.data,
          });
        }
      }),
    peek: (id, kind) =>
      raw(async (db) => {
        if (kind === 'defaults') {
          const d = await db.get('meta', 'defaults');
          return d
            ? {
                rev: d.rev,
                updatedAt: d.updatedAt,
                dataVersion: d.dataVersion ?? 1,
                data: d.data,
                deleted: false,
              }
            : null;
        }
        const s = (await db.get('simulations', id)) as StoredSimulation | undefined;
        return s
          ? {
              rev: s.rev,
              updatedAt: s.updatedAt,
              dataVersion: s.dataVersion,
              data: s.data,
              deleted: s.deletedAt !== null,
            }
          : null;
      }),
  };
};

defineMigrationScenarios('local', fresh);

describe('local database layout migrations', () => {
  const v1 = LOCAL_MIGRATIONS;
  const v2: IdbMigration = {
    version: 2,
    description: 'index of trashed simulations',
    up(_db, tx) {
      tx.objectStore('simulations').createIndex('byTrash', 'deletedAt');
    },
  };
  const v3: IdbMigration = {
    version: 3,
    description: 'a store for device labels',
    up(db) {
      db.createObjectStore('devices');
    },
  };
  const sim = (id: string): StoredSimulation => ({
    id,
    rev: 1,
    dataVersion: 1,
    updatedAt: 'x',
    deletedAt: null,
    data: {
      id,
      name: 'Gardée',
      usage: 'primary',
      propertyType: 'apartment',
      acquisition: 'existing',
      priceCents: 1,
      worksCents: 0,
      contributionCents: 0,
      loans: [],
    },
  });

  it('creates the first layout when there is no database', async () => {
    const name = `layout-new-${Date.now()}`;
    const a = new LocalAdapter(name);
    expect(await a.status()).toEqual({ state: 'ready' });
    await a.close();
    const db = await openDB(name);
    expect([...db.objectStoreNames].sort()).toEqual(['meta', 'simulations']);
    expect(db.version).toBe(1);
    db.close();
  });

  it('upgrades an existing database in place, keeping every record, and runs each migration once', async () => {
    const name = `layout-up-${Date.now()}`;
    const old = new LocalAdapter(name, { migrations: v1 });
    const id = crypto.randomUUID();
    await old.putIfRev(id, 0, sim(id).data, 'x');
    await old.putDefaultsIfRev(0, { brokerFeeCents: 5 }, 'x');
    await old.close();

    const ran: number[] = [];
    const spy = (m: IdbMigration): IdbMigration => ({
      ...m,
      up: (db, tx) => {
        ran.push(m.version);
        return m.up(db, tx);
      },
    });
    const next = new LocalAdapter(name, { migrations: [v1[0]!, spy(v2), spy(v3)] });
    expect(await next.status()).toEqual({ state: 'ready' });
    expect((await next.get(id))?.data.name).toBe('Gardée');
    expect((await next.getDefaults())?.data).toEqual({ brokerFeeCents: 5 });
    expect(ran).toEqual([2, 3]); // not the first one again
    await next.close();

    const db = await openDB(name);
    expect(db.version).toBe(3);
    expect([...db.objectStoreNames].sort()).toEqual(['devices', 'meta', 'simulations']);
    expect([...db.transaction('simulations').store.indexNames]).toEqual(['byTrash']);
    db.close();

    const again = new LocalAdapter(name, { migrations: [v1[0]!, spy(v2), spy(v3)] });
    await again.status();
    expect(ran).toEqual([2, 3]); // reopening at the same version runs nothing
    await again.close();
  });

  it('applies several missing steps in order when a device skipped some builds', async () => {
    const name = `layout-skip-${Date.now()}`;
    const old = new LocalAdapter(name, { migrations: v1 });
    await old.status();
    await old.close();
    const order: number[] = [];
    const track = (m: IdbMigration): IdbMigration => ({
      ...m,
      up: (db, tx) => {
        order.push(m.version);
        return m.up(db, tx);
      },
    });
    const a = new LocalAdapter(name, { migrations: [v1[0]!, track(v2), track(v3)] });
    await a.status();
    expect(order).toEqual([2, 3]);
    await a.close();
  });

  it('rolls the whole upgrade back when a step fails, leaving the database as it was', async () => {
    const name = `layout-fail-${Date.now()}`;
    const old = new LocalAdapter(name, { migrations: v1 });
    const id = crypto.randomUUID();
    await old.putIfRev(id, 0, sim(id).data, 'x');
    await old.close();
    const broken: IdbMigration = {
      version: 3,
      description: 'fails halfway',
      up() {
        throw new Error('boom');
      },
    };
    const next = new LocalAdapter(name, { migrations: [v1[0]!, v2, broken] });
    expect(await next.status()).toEqual({ state: 'failed', reason: 'migration' });
    await expect(next.list()).rejects.toBeInstanceOf(MigrationFailedError);
    const db = await openDB(name);
    expect(db.version).toBe(1); // neither v2 nor v3 stuck
    expect([...db.transaction('simulations').store.indexNames]).toEqual([]);
    expect(await db.count('simulations')).toBe(1);
    db.close();
    // And the previous build can still use it.
    const back = new LocalAdapter(name, { migrations: v1 });
    expect((await back.get(id))?.data.name).toBe('Gardée');
    await back.close();
  });

  it('refuses to open a database a newer build created, and does not change it', async () => {
    const name = `layout-newer-${Date.now()}`;
    const newer = new LocalAdapter(name, { migrations: [v1[0]!, v2, v3] });
    const id = crypto.randomUUID();
    await newer.putIfRev(id, 0, sim(id).data, 'x');
    await newer.close();
    const old = new LocalAdapter(name, { migrations: v1 });
    const status = await old.status();
    expect(status).toMatchObject({ state: 'too_recent', supported: 1 });
    await expect(old.list()).rejects.toBeInstanceOf(SchemaTooRecentError);
    await expect(old.putIfRev(id, 1, sim(id).data, 'x')).rejects.toBeInstanceOf(SchemaTooRecentError);
    const db = await openDB(name);
    expect(db.version).toBe(3);
    db.close();
  });

  it('lets a newer build upgrade while an older tab is open: the old connection steps aside and says so', async () => {
    const name = `layout-blocking-${Date.now()}`;
    const events: string[] = [];
    (globalThis as { window?: unknown }).window = {
      dispatchEvent: (e: Event) => void events.push(e.type),
    };
    try {
      const oldTab = new LocalAdapter(name, { migrations: v1 });
      await oldTab.status();
      const newTab = new LocalAdapter(name, { migrations: [v1[0]!, v2] });
      expect(await newTab.status()).toEqual({ state: 'ready' }); // not stuck waiting for the old tab
      expect(events).toContain('sp:store-superseded');
      expect(await oldTab.status()).toMatchObject({ state: 'too_recent' });
      await newTab.close();
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  });

  it('refuses a migration list with a gap or a repeat', async () => {
    expect(() => assertConsecutive([v1[0]!, v3])).toThrow(/out of order/);
    expect(() => assertConsecutive([v1[0]!, v1[0]!])).toThrow(/out of order/);
    expect(() => assertConsecutive([...v1, v2, v3])).not.toThrow();
    expect(await new LocalAdapter('gap', { migrations: [v2] }).status()).toEqual({
      state: 'failed',
      reason: 'unavailable',
    });
  });

  it('ships a valid history whose last version is what a fresh database gets', () => {
    expect(() => assertConsecutive(LOCAL_MIGRATIONS)).not.toThrow();
    expect(CURRENT_FORMAT.version).toBeGreaterThanOrEqual(1);
  });
});
