import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import type { DataFormat } from '../domain/format';
import type { SimulationInput, StoredSimulation } from '../domain/simulation';
import { DEFAULTS_HISTORY, HISTORY } from './migration.contract';
import { Mirror, MIRROR_MIGRATIONS, type Draft } from './mirror';

let n = 0;
const name = () => `mirror-test-${Date.now()}-${(n += 1)}`;
const current = (id: string, over: Partial<SimulationInput> = {}): SimulationInput => ({
  id,
  name: 'Appart',
  usage: 'primary',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 20_000_000,
  worksCents: 0,
  contributionCents: 0,
  loans: [],
  ...over,
});
const without = (o: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const legacy = (id: string) => {
  const rest = without(current(id), 'priceCents', 'name');
  return { ...rest, title: 'Ancien', legacyPrice: 7 };
};
const stored = (id: string, over: Partial<StoredSimulation> = {}): StoredSimulation => ({
  id,
  rev: 1,
  dataVersion: 1,
  updatedAt: 'x',
  deletedAt: null,
  data: current(id),
  ...over,
});
/** Writes into the copy the way an earlier build did, without going through `Mirror`. */
async function raw(dbName: string, store: string, value: unknown, key?: string) {
  const db = await openDB(dbName);
  await db.put(store, value, key);
  db.close();
}

describe('Mirror (offline copy)', () => {
  it('never goes back in time and keeps the newest revision of a document', async () => {
    const m = new Mirror(name());
    const id = crypto.randomUUID();
    await m.putSims([stored(id, { rev: 5, data: current(id, { name: 'Neuf' }) })]);
    await m.putSims([stored(id, { rev: 3, data: current(id, { name: 'Ancien' }) })]);
    expect((await m.getSim(id))?.data.name).toBe('Neuf');
    await m.putSims([stored(id, { rev: 5, data: current(id, { name: 'Même rev' }) })]);
    expect((await m.getSim(id))?.data.name).toBe('Même rev');
  });

  it('prunes what the database no longer lists, only on the side that was read', async () => {
    const m = new Mirror(name());
    const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    await m.putSims([stored(a), stored(b), stored(c, { deletedAt: 'y' })]);
    await m.prune(false, [a]); // live list now has only `a`
    expect((await m.allSims()).map((s) => s.id).sort()).toEqual([a, c].sort());
    await m.prune(true, []); // trash is now empty
    expect((await m.allSims()).map((s) => s.id)).toEqual([a]);
  });

  it('reads copies written in an older data format as current ones', async () => {
    const db = name();
    const id = crypto.randomUUID();
    const first = new Mirror(db);
    await first.putSims([stored(id)]); // creates the layout
    await first.close();
    await raw(db, 'sims', stored(id, { rev: 2, data: legacy(id) as unknown as SimulationInput }));
    await raw(
      db,
      'meta',
      { rev: 1, updatedAt: 'x', dataVersion: 1, data: { brokerFeeCents: 9 } },
      'defaults',
    );
    const m = new Mirror(db, { format: HISTORY });
    expect((await m.getSim(id))?.data).toEqual(current(id, { name: 'Ancien', priceCents: 7 }));
    expect((await m.allSims()).map((s) => s.id)).toContain(id);
    await m.close();
    // The common values have their own history (they hold a subset of the fields).
    const d = new Mirror(db, { format: DEFAULTS_HISTORY });
    expect((await d.getDefaults())?.data).toEqual({ brokerFeeCents: 9 });
  });

  it('skips a copy it cannot read without deleting it', async () => {
    const db = name();
    const [ok, future, broken] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const first = new Mirror(db);
    await first.putSims([stored(ok)]);
    await first.close();
    await raw(db, 'sims', stored(future, { dataVersion: 99, data: { shape: 'newer' } as never }));
    await raw(db, 'sims', stored(broken, { data: { nope: 1 } as never }));
    const m = new Mirror(db);
    expect((await m.allSims()).map((s) => s.id)).toEqual([ok]);
    expect(await m.getSim(future)).toBeNull();
    const check = await openDB(db);
    expect(await check.count('sims')).toBe(3); // still there
    check.close();
  });

  it('upgrades a draft written in an older format, and keeps one it cannot read', async () => {
    const db = name();
    const [id, future] = [crypto.randomUUID(), crypto.randomUUID()];
    const first = new Mirror(db);
    await first.put({
      id: crypto.randomUUID(),
      data: current('x'),
      base: current('x'),
      rev: 1,
      savedAt: 'x',
    });
    await first.close();
    const old = { id, rev: 2, savedAt: 's', data: legacy(id), base: legacy(id) }; // no dataVersion: version 1
    await raw(db, 'drafts', old);
    await raw(db, 'drafts', { ...old, id: future, dataVersion: 9 });
    const m = new Mirror(db, { format: HISTORY });
    const got = (await m.get(id)) as Draft;
    expect(got.data).toEqual(current(id, { name: 'Ancien', priceCents: 7 }));
    expect(got.base).toEqual(current(id, { name: 'Ancien', priceCents: 7 }));
    expect(await m.get(future)).toBeNull();
    expect(await m.draftCount()).toBe(3); // the unreadable draft was NOT deleted: it is the user's work
  });

  it('stamps what it writes with the format in use', async () => {
    const db = name();
    const fmt: DataFormat = { version: 4, upcasters: {} };
    const m = new Mirror(db, { format: fmt });
    const id = crypto.randomUUID();
    await m.put({ id, data: current(id), base: current(id), rev: 1, savedAt: 'x' });
    await m.putSims([stored(id)]);
    const check = await openDB(db);
    expect((await check.get('drafts', id)).dataVersion).toBe(4);
    expect((await check.get('sims', id)).dataVersion).toBe(4);
    check.close();
  });

  it('upgrades its own layout without losing a draft', async () => {
    const db = name();
    const id = crypto.randomUUID();
    const v1 = new Mirror(db);
    await v1.put({ id, data: current(id), base: current(id), rev: 1, savedAt: 'x' });
    await v1.close();
    const v2 = new Mirror(db, {
      migrations: [
        ...MIRROR_MIGRATIONS,
        {
          version: 2,
          description: 'an index on the trash state',
          up(_d, tx) {
            tx.objectStore('sims').createIndex('byTrash', 'deletedAt');
          },
        },
      ],
    });
    expect((await v2.get(id))?.rev).toBe(1);
    expect(await v2.draftCount()).toBe(1);
  });
});
