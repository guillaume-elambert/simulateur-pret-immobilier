import { describe, expect, it } from 'vitest';
import type { DataFormat } from '../domain/format';
import type { SimulationInput } from '../domain/simulation';
import type { StorageAdapter } from './adapter';
import { UnreadableDataError } from './errors';

/** A stored document exactly as an engine holds it, whoever wrote it. */
export interface RawRow {
  id: string;
  kind?: 'simulation' | 'defaults';
  dataVersion: number;
  data: unknown;
  deleted?: boolean;
  updatedAt?: string;
  rev?: number;
}

export interface MigrationHarness {
  /** A new adapter on THIS store, reading and writing `format` (default: the app's). */
  make(format?: DataFormat): Promise<StorageAdapter>;
  /** Writes a row as an older (or newer, or broken) build would have, bypassing every adapter. */
  seed(row: RawRow): Promise<void>;
  /** The row as stored (null: none). */
  peek(id: string, kind?: 'simulation' | 'defaults'): Promise<Required<Omit<RawRow, 'id' | 'kind'>> | null>;
}

/** A pretend history: v1 stored `legacyPrice`, v2 renamed it `priceCents`, v3 renamed `title` to `name`. */
export const HISTORY: DataFormat = {
  version: 3,
  upcasters: {
    1: ({ legacyPrice, ...rest }) => ({ ...rest, priceCents: legacyPrice }),
    2: ({ title, ...rest }) => ({ ...rest, name: title }),
  },
};
/** Same history for the common values: v1 stored `oldFee`, v2 renamed it `brokerFeeCents`. */
export const DEFAULTS_HISTORY: DataFormat = {
  version: 2,
  upcasters: { 1: (r) => ('oldFee' in r ? { brokerFeeCents: r.oldFee } : r) },
};

const current = (id: string, over: Partial<SimulationInput> = {}): SimulationInput => ({
  id,
  name: 'Appart',
  usage: 'primary',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 20_000_000,
  worksCents: 0,
  contributionCents: 1_000_000,
  loans: [],
  ...over,
});
const without = (o: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const legacyV1 = (id: string) => {
  const rest = without(current(id), 'priceCents', 'name');
  return { ...rest, title: 'Appart', legacyPrice: 20_000_000 };
};

/**
 * What a store must do when the format of its documents changes (SPEC §7.3), identical for every engine: old documents
 * are read as current ones, rewritten on demand without losing anything, and what this build cannot read is reported
 * and left alone, never overwritten or allowed to break the rest.
 */
export function defineMigrationScenarios(label: string, fresh: () => Promise<MigrationHarness>) {
  const uuid = () => crypto.randomUUID();

  describe(`data format migrations (${label})`, () => {
    it('reports a prepared store as ready', async () => {
      const h = await fresh();
      expect(await (await h.make()).status()).toEqual({ state: 'ready' });
    });

    it('reads a document stored in an older format as a current one, without rewriting it', async () => {
      const h = await fresh();
      const id = uuid();
      await h.seed({ id, dataVersion: 1, data: legacyV1(id), rev: 4, updatedAt: 'old' });
      const a = await h.make(HISTORY);
      const got = await a.get(id);
      expect(got?.data).toEqual(current(id));
      expect(got).toMatchObject({ rev: 4, dataVersion: 3, updatedAt: 'old' });
      expect((await a.list()).find((s) => s.id === id)?.data).toEqual(current(id));
      expect(await h.peek(id)).toMatchObject({ dataVersion: 1, rev: 4 }); // reading never writes
    });

    it('rewrites old documents to the current format, keeping revision order, date and trash state', async () => {
      const h = await fresh();
      const [live, trashed, half] = [uuid(), uuid(), uuid()];
      await h.seed({ id: live, dataVersion: 1, data: legacyV1(live), rev: 2, updatedAt: 'u1' });
      await h.seed({
        id: trashed,
        dataVersion: 1,
        data: legacyV1(trashed),
        rev: 5,
        deleted: true,
        updatedAt: 'u2',
      });
      const rest = without(current(half), 'priceCents', 'name');
      await h.seed({
        id: half,
        dataVersion: 2,
        data: { ...rest, title: 'Mi-chemin', priceCents: 1 },
        rev: 1,
      });
      const a = await h.make(HISTORY);
      const report = await a.upgradeData();
      expect(report.failed).toBe(0);
      expect(report.upgraded).toBeGreaterThanOrEqual(3);
      expect(await h.peek(live)).toMatchObject({ dataVersion: 3, rev: 3, updatedAt: 'u1', deleted: false });
      expect(await h.peek(trashed)).toMatchObject({ dataVersion: 3, rev: 6, updatedAt: 'u2', deleted: true });
      expect(await h.peek(half)).toMatchObject({ dataVersion: 3, rev: 2 });
      expect((await a.get(live))?.data).toEqual(current(live));
      expect((await a.listDeleted()).map((s) => s.id)).toContain(trashed);
      expect((await a.list()).map((s) => s.id)).not.toContain(trashed);
      expect((await a.get(half))?.data.name).toBe('Mi-chemin');
      // Idempotent: nothing is left to do, nothing is bumped again.
      expect((await a.upgradeData()).upgraded).toBe(0);
      expect(await h.peek(live)).toMatchObject({ rev: 3 });
    });

    it('lets two devices upgrade at the same time: every document is rewritten once', async () => {
      const h = await fresh();
      const ids = Array.from({ length: 6 }, uuid);
      for (const id of ids) await h.seed({ id, dataVersion: 1, data: legacyV1(id), rev: 1 });
      const [a, b] = [await h.make(HISTORY), await h.make(HISTORY)];
      const [ra, rb] = await Promise.all([a.upgradeData(), b.upgradeData()]);
      expect(ra.failed + rb.failed).toBe(0);
      expect(ra.upgraded + rb.upgraded).toBeGreaterThanOrEqual(ids.length);
      for (const id of ids) expect(await h.peek(id)).toMatchObject({ dataVersion: 3, rev: 2 });
    });

    it('upgrades the common values too', async () => {
      const h = await fresh();
      await h.seed({ id: 'defaults', kind: 'defaults', dataVersion: 1, data: { oldFee: 150_000 }, rev: 2 });
      const a = await h.make(DEFAULTS_HISTORY);
      expect((await a.getDefaults())?.data).toEqual({ brokerFeeCents: 150_000 });
      expect((await a.upgradeData()).upgraded).toBeGreaterThanOrEqual(1);
      expect(await h.peek('defaults', 'defaults')).toMatchObject({ dataVersion: 2, rev: 3 });
      expect((await a.getDefaults())?.data).toEqual({ brokerFeeCents: 150_000 });
    });

    it('writes with the current format version', async () => {
      const h = await fresh();
      const id = uuid();
      const a = await h.make(HISTORY);
      await a.putIfRev(id, 0, current(id), 'x');
      expect(await h.peek(id)).toMatchObject({ dataVersion: 3 });
    });

    it('hides documents written by a newer build, reports them, and never overwrites them', async () => {
      const h = await fresh();
      const [ok, future] = [uuid(), uuid()];
      await h.seed({ id: ok, dataVersion: 1, data: current(ok), rev: 1 });
      await h.seed({ id: future, dataVersion: 99, data: { whatever: 'a newer shape' }, rev: 7 });
      const a = await h.make();
      expect((await a.list()).map((s) => s.id)).toEqual(expect.arrayContaining([ok]));
      expect((await a.list()).map((s) => s.id)).not.toContain(future);
      expect(await a.get(future)).toBeNull();
      expect(a.readIssues()).toContainEqual({ id: future, reason: 'too_recent', trashed: false });
      await expect(a.putIfRev(future, 7, current(future), 'x')).rejects.toBeInstanceOf(UnreadableDataError);
      await expect(a.softDelete(future, 7, 'x')).rejects.toBeInstanceOf(UnreadableDataError);
      expect((await a.upgradeData()).failed).toBe(0);
      expect(await h.peek(future)).toMatchObject({
        dataVersion: 99,
        rev: 7,
        data: { whatever: 'a newer shape' },
      });
      expect(await a.putIfRev(future, 0, current(future), 'x')).toMatchObject({ ok: false, conflict: true });
    });

    it('does not let one invalid document break the others, and says which one', async () => {
      const h = await fresh();
      const [ok, bad, badTrash] = [uuid(), uuid(), uuid()];
      await h.seed({ id: ok, dataVersion: 1, data: current(ok), rev: 1 });
      await h.seed({ id: bad, dataVersion: 1, data: { id: bad, name: 42, zone: 'A' }, rev: 1 });
      await h.seed({ id: badTrash, dataVersion: 1, data: 'garbage', rev: 1, deleted: true });
      const a = await h.make();
      expect((await a.list()).map((s) => s.id)).toContain(ok);
      expect((await a.list()).map((s) => s.id)).not.toContain(bad);
      await a.listDeleted();
      expect(a.readIssues()).toEqual(
        expect.arrayContaining([
          { id: bad, reason: 'invalid', trashed: false },
          { id: badTrash, reason: 'invalid', trashed: true },
        ]),
      );
      expect((await a.upgradeData()).failed).toBe(0); // current version: not its business
      expect(await h.peek(bad)).toMatchObject({ rev: 1 });
    });

    it('counts a document it cannot upgrade as failed and leaves it as it was', async () => {
      const h = await fresh();
      const id = uuid();
      await h.seed({ id, dataVersion: 1, data: { id, title: 'x' }, rev: 3 }); // no legacyPrice: invalid once upgraded
      const a = await h.make(HISTORY);
      expect((await a.upgradeData()).failed).toBeGreaterThanOrEqual(1);
      expect(await h.peek(id)).toMatchObject({ dataVersion: 1, rev: 3 });
      expect(await a.get(id)).toBeNull();
      expect(a.readIssues()).toContainEqual({ id, reason: 'invalid', trashed: false });
    });

    it('forgets an issue once the document is fixed', async () => {
      const h = await fresh();
      const id = uuid();
      await h.seed({ id, dataVersion: 1, data: { nope: true }, rev: 1 });
      const a = await h.make();
      await a.list();
      expect(a.readIssues().map((i) => i.id)).toContain(id);
      await h.seed({ id, dataVersion: 1, data: current(id), rev: 2 });
      await a.list();
      expect(a.readIssues().map((i) => i.id)).not.toContain(id);
    });
  });
}
