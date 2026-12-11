import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LocalAdapter } from './local';
import type { SimulationInput } from '../domain/simulation';

const sim = (id: string): SimulationInput => ({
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
});
const ID = '11111111-1111-4111-8111-111111111111';

describe('StorageAdapter contract (local)', () => {
  it('creates, reads and bumps rev', async () => {
    const a = new LocalAdapter('t1');
    expect(await a.putIfRev(ID, 0, sim(ID), '2026-12-11')).toEqual({ ok: true, rev: 1 });
    expect(await a.putIfRev(ID, 1, sim(ID), '2026-12-12')).toEqual({ ok: true, rev: 2 });
    expect((await a.get(ID))?.rev).toBe(2);
  });

  it('allows exactly one winner among parallel writes with the same baseRev', async () => {
    const a = new LocalAdapter('t2');
    await a.putIfRev(ID, 0, sim(ID), 'x');
    const rs = await Promise.all(Array.from({ length: 12 }, () => a.putIfRev(ID, 1, sim(ID), 'x')));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
  });

  it('never persists derived fields (ADR-016)', async () => {
    const a = new LocalAdapter('t3');
    const bad = { ...sim(ID), zone: 'A', monthlyPayment: 123 } as unknown as SimulationInput;
    await expect(a.putIfRev(ID, 0, bad, 'x')).rejects.toThrow();
    expect(await a.get(ID)).toBeNull();
  });

  it('soft-deletes', async () => {
    const a = new LocalAdapter('t4');
    await a.putIfRev(ID, 0, sim(ID), 'x');
    await a.softDelete(ID, 1, 'y');
    expect(await a.list()).toHaveLength(0);
  });

  it('lists the trash and restores a simulation', async () => {
    const a = new LocalAdapter('t5');
    await a.putIfRev(ID, 0, sim(ID), 'x');
    await a.softDelete(ID, 1, 'y');
    expect((await a.listDeleted()).map((s) => s.id)).toEqual([ID]);
    expect(await a.restore(ID, 1, 'z')).toEqual({ ok: false, conflict: true, current: expect.anything() }); // stale baseRev
    expect(await a.restore(ID, 2, 'z')).toEqual({ ok: true, rev: 3 });
    expect((await a.list()).map((s) => s.id)).toEqual([ID]);
    expect(await a.listDeleted()).toEqual([]);
  });

  it('stores common values with compare-and-swap and rejects project data', async () => {
    const a = new LocalAdapter('t-defaults');
    expect(await a.getDefaults()).toBeNull();
    expect(await a.putDefaultsIfRev(0, { brokerFeeCents: 200_000 }, 'x')).toEqual({ ok: true, rev: 1 });
    expect((await a.getDefaults())?.data).toEqual({ brokerFeeCents: 200_000 });
    const stale = await a.putDefaultsIfRev(0, { brokerFeeCents: 1 }, 'x');
    expect(stale.ok).toBe(false);
    await expect(a.putDefaultsIfRev(1, { priceCents: 1 } as never, 'x')).rejects.toThrow();
    expect((await a.getDefaults())?.rev).toBe(1);
  });
});
