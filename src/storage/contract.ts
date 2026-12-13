import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import type { StorageAdapter } from './adapter';

/**
 * The StorageAdapter contract, shared by every adapter (SPEC §7.2, ADR-015). `make` returns an adapter on a store that
 * may already hold other data: tests use fresh ids and only look at their own documents. `fresh` (optional) returns an
 * adapter on a store with no common values yet, for the tests of the defaults.
 */
export function defineContract(
  label: string,
  make: () => Promise<StorageAdapter>,
  fresh: () => Promise<StorageAdapter> = make,
) {
  const uuid = () => crypto.randomUUID();
  const sim = (id: string, over: Partial<SimulationInput> = {}): SimulationInput => ({
    id,
    name: 'Test',
    usage: 'primary',
    communeInsee: '73065',
    propertyType: 'apartment',
    acquisition: 'existing',
    priceCents: 20_000_000,
    worksCents: 0,
    contributionCents: 2_000_000,
    loans: [],
    ...over,
  });
  const ids = async (a: StorageAdapter) => (await a.list()).map((s) => s.id);

  describe(`StorageAdapter contract (${label})`, () => {
    it('creates, reads and bumps rev', async () => {
      const a = await make();
      const id = uuid();
      expect(await a.get(id)).toBeNull();
      expect(await a.putIfRev(id, 0, sim(id), '2026-12-11')).toEqual({ ok: true, rev: 1 });
      expect(await a.putIfRev(id, 1, sim(id, { name: 'Autre' }), '2026-12-12')).toEqual({ ok: true, rev: 2 });
      const got = await a.get(id);
      expect(got?.rev).toBe(2);
      expect(got?.data.name).toBe('Autre');
      expect(got?.deletedAt).toBeNull();
    });

    it('returns exactly what was written, nested values included', async () => {
      const a = await make();
      const id = uuid();
      const full = sim(id, {
        notes: 'Visite samedi — étage 3',
        loans: [
          {
            id: uuid(),
            kind: 'bank',
            amountMode: 'remaining',
            years: 20,
            annualRatePercent: 3.4,
            deferral: { kind: 'partial', months: 6 },
          },
        ],
        bankDeferral: { enabled: true, delayMonths: 12, items: { 'aid:ptz': { kind: 'none' } } },
        comparedYears: [10, 15, 20],
      });
      await a.putIfRev(id, 0, full, 'x');
      expect((await a.get(id))?.data).toEqual(full);
      expect((await a.list()).find((s) => s.id === id)?.data).toEqual(full);
    });

    it('refuses a write on a stale or unknown revision and hands back the current one', async () => {
      const a = await make();
      const id = uuid();
      expect(await a.putIfRev(id, 3, sim(id), 'x')).toEqual({ ok: false, conflict: true, current: null });
      await a.putIfRev(id, 0, sim(id), 'x');
      const stale = await a.putIfRev(id, 0, sim(id, { name: 'Tard' }), 'x');
      expect(stale).toMatchObject({ ok: false, conflict: true, current: { rev: 1 } });
      expect((await a.get(id))?.data.name).toBe('Test');
    });

    it('allows exactly one winner among parallel writes with the same baseRev', async () => {
      const a = await make();
      for (let round = 0; round < 5; round += 1) {
        const id = uuid();
        await a.putIfRev(id, 0, sim(id), 'x');
        const rs = await Promise.all(
          Array.from({ length: 12 }, (_, n) => a.putIfRev(id, 1, sim(id, { name: `w${n}` }), 'x')),
        );
        expect(rs.filter((r) => r.ok)).toHaveLength(1);
        expect((await a.get(id))?.rev).toBe(2);
      }
    });

    it('allows exactly one creator among parallel creations of the same id', async () => {
      const a = await make();
      const id = uuid();
      const rs = await Promise.all(
        Array.from({ length: 8 }, (_, n) => a.putIfRev(id, 0, sim(id, { name: `c${n}` }), 'x')),
      );
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect((await a.get(id))?.rev).toBe(1);
    });

    it('works from two adapters on the same store', async () => {
      const a = await make();
      const b = await make();
      const id = uuid();
      await a.putIfRev(id, 0, sim(id), 'x');
      expect((await b.get(id))?.rev).toBe(1);
      expect(await b.putIfRev(id, 1, sim(id, { name: 'B' }), 'x')).toEqual({ ok: true, rev: 2 });
      expect(await a.putIfRev(id, 1, sim(id, { name: 'A' }), 'x')).toMatchObject({
        ok: false,
        conflict: true,
      });
      expect((await a.get(id))?.data.name).toBe('B');
    });

    it('never persists derived fields (ADR-016)', async () => {
      const a = await make();
      const id = uuid();
      const bad = { ...sim(id), zone: 'A', monthlyPayment: 123 } as unknown as SimulationInput;
      await expect(a.putIfRev(id, 0, bad, 'x')).rejects.toThrow();
      expect(await a.get(id)).toBeNull();
    });

    it('soft-deletes, lists the trash and restores', async () => {
      const a = await make();
      const id = uuid();
      await a.putIfRev(id, 0, sim(id), 'x');
      expect(await a.softDelete(id, 1, 'y')).toEqual({ ok: true, rev: 2 });
      expect(await ids(a)).not.toContain(id);
      expect((await a.listDeleted()).map((s) => s.id)).toContain(id);
      expect((await a.get(id))?.deletedAt).toBe('y');
      expect(await a.restore(id, 1, 'z')).toMatchObject({ ok: false, conflict: true }); // stale baseRev
      expect(await a.restore(id, 2, 'z')).toEqual({ ok: true, rev: 3 });
      expect(await ids(a)).toContain(id);
      expect((await a.listDeleted()).map((s) => s.id)).not.toContain(id);
    });

    it('refuses to delete or restore a stale or unknown simulation', async () => {
      const a = await make();
      const id = uuid();
      expect(await a.softDelete(id, 1, 'x')).toEqual({ ok: false, conflict: true, current: null });
      await a.putIfRev(id, 0, sim(id), 'x');
      expect(await a.softDelete(id, 5, 'x')).toMatchObject({ ok: false, conflict: true });
      expect(await ids(a)).toContain(id);
    });

    it('deletes a trashed simulation for good, and does so only once', async () => {
      const a = await make();
      const id = uuid();
      await a.putIfRev(id, 0, sim(id), 'x');
      await a.putIfRev(id, 1, sim(id, { name: 'Deuxième' }), 'x');
      expect(await a.softDelete(id, 2, 'y')).toEqual({ ok: true, rev: 3 });
      expect(await a.purge(id, 3)).toEqual({ ok: true });
      expect(await a.get(id)).toBeNull();
      expect((await a.listDeleted()).map((s) => s.id)).not.toContain(id);
      expect(await ids(a)).not.toContain(id);
      expect(await a.purge(id, 3)).toEqual({ ok: true }); // already gone: done
      // The id is free again, and starts over like any new simulation.
      expect(await a.putIfRev(id, 0, sim(id, { name: 'Nouvelle' }), 'z')).toEqual({ ok: true, rev: 1 });
      expect(await a.putIfRev(id, 1, sim(id, { name: 'Encore' }), 'z')).toEqual({ ok: true, rev: 2 });
      expect((await a.get(id))?.data.name).toBe('Encore');
    });

    it('never deletes a simulation that is not in the trash, or has moved since it was read', async () => {
      const a = await make();
      const id = uuid();
      await a.putIfRev(id, 0, sim(id), 'x');
      expect(await a.purge(id, 1)).toMatchObject({ ok: false, conflict: true, current: { id, rev: 1 } });
      expect((await a.get(id))?.rev).toBe(1);
      await a.softDelete(id, 1, 'y');
      expect(await a.purge(id, 1)).toMatchObject({ ok: false, conflict: true }); // stale revision
      expect(await a.restore(id, 2, 'z')).toEqual({ ok: true, rev: 3 });
      expect(await a.purge(id, 2)).toMatchObject({ ok: false, conflict: true }); // it was restored meanwhile
      expect(await a.purge(id, 3)).toMatchObject({ ok: false, conflict: true }); // and is live again
      expect((await a.get(id))?.rev).toBe(3);
    });

    it('lets exactly one of a purge and a restore of the same trashed simulation win', async () => {
      const a = await make();
      const b = await make();
      for (let round = 0; round < 5; round += 1) {
        const id = uuid();
        await a.putIfRev(id, 0, sim(id), 'x');
        await a.softDelete(id, 1, 'y');
        const [p, r] = await Promise.all([a.purge(id, 2), b.restore(id, 2, 'z')]);
        expect(Number(p.ok) + Number(r.ok)).toBe(1);
        expect(await a.get(id)).toEqual(p.ok ? null : expect.objectContaining({ rev: 3 }));
      }
    });

    it('stores common values with compare-and-swap and rejects project data', async () => {
      const a = await fresh();
      expect(await a.getDefaults()).toBeNull();
      expect(await a.putDefaultsIfRev(0, { brokerFeeCents: 200_000 }, 'x')).toEqual({ ok: true, rev: 1 });
      expect((await a.getDefaults())?.data).toEqual({ brokerFeeCents: 200_000 });
      const stale = await a.putDefaultsIfRev(0, { brokerFeeCents: 1 }, 'x');
      expect(stale.ok).toBe(false);
      await expect(a.putDefaultsIfRev(1, { priceCents: 1 } as never, 'x')).rejects.toThrow();
      expect((await a.getDefaults())?.rev).toBe(1);
      expect(await a.putDefaultsIfRev(1, { brokerFeeCents: 300_000 }, 'y')).toEqual({ ok: true, rev: 2 });
    });
  });
}
