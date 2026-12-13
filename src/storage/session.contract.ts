import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import type { StorageAdapter } from './adapter';
import { SimulationSession } from './session';

/**
 * "Two devices edit the same simulation" (ADR-015), on any adapter: each device has its own adapter object on the
 * same store. Nothing may be lost; what both changed differently is put to the user.
 */
export function defineSessionScenarios(label: string, make: () => Promise<StorageAdapter>) {
  const base = (id: string): SimulationInput => ({
    id,
    name: 'Départ',
    usage: 'primary',
    propertyType: 'apartment',
    acquisition: 'existing',
    priceCents: 20_000_000,
    worksCents: 0,
    contributionCents: 1_000_000,
    loans: [],
  });
  const device = async (id: string) => {
    const s = new SimulationSession(await make(), id);
    await s.load();
    return s;
  };
  const setup = async () => {
    const id = crypto.randomUUID();
    const seed = await make();
    await seed.putIfRev(id, 0, base(id), 'x');
    return { id, a: await device(id), b: await device(id), seed };
  };

  describe(`two devices on one simulation (${label})`, () => {
    it('is loaded once: a second load (StrictMode) never replaces what was typed since', async () => {
      const { id, a } = await setup();
      const second = a.load(); // as React's StrictMode does in development
      a.edit({ name: 'Tapé entre-temps' });
      await second;
      expect(a.getState().data?.name).toBe('Tapé entre-temps');
      await a.flush();
      expect((await (await make()).get(id))?.data.name).toBe('Tapé entre-temps');
    });

    it('keeps both edits when they touch different fields', async () => {
      const { id, a, b, seed } = await setup();
      a.edit({ name: 'De A' });
      b.edit({ priceCents: 25_000_000 });
      await a.flush();
      await b.flush();
      expect(b.getState().status).toBe('ready');
      expect(b.getState().data).toMatchObject({ name: 'De A', priceCents: 25_000_000 });
      expect(b.getState().remote).toEqual(['name']);
      expect((await seed.get(id))?.data).toMatchObject({ name: 'De A', priceCents: 25_000_000 });
      await a.refresh();
      expect(a.getState().data).toMatchObject({ name: 'De A', priceCents: 25_000_000 });
      expect(a.getState().pending).toBe(false);
    });

    it('adopts the other version when nothing was edited here, and says what changed', async () => {
      const { id, a, b, seed } = await setup();
      a.edit({ name: 'Nouveau', worksCents: 500 });
      await a.flush();
      const rev = (await seed.get(id))!.rev;
      await b.onChange({ id, rev });
      const s = b.getState();
      expect(s.data).toMatchObject({ name: 'Nouveau', worksCents: 500 });
      expect(s.remote).toEqual(['name', 'worksCents']);
      expect(s.external).toBe(1);
      expect(s.pending).toBe(false);
      expect((await seed.get(id))!.rev).toBe(rev); // adopting writes nothing
      b.dismissRemote();
      expect(b.getState().remote).toEqual([]);
    });

    it('ignores the echo of its own write and other documents', async () => {
      const { id, a } = await setup();
      a.edit({ name: 'Moi' });
      await a.flush();
      const before = a.getState();
      await a.onChange({ id, rev: before.rev });
      await a.onChange({ id: crypto.randomUUID(), rev: 99 });
      expect(a.getState()).toBe(before);
    });

    it('asks the user when both changed the same field differently, then saves the choice', async () => {
      const { id, a, b, seed } = await setup();
      a.edit({ priceCents: 21_000_000 });
      b.edit({ priceCents: 22_000_000, name: 'Nom de B' });
      await a.flush();
      await b.flush();
      const s = b.getState();
      expect(s.status).toBe('conflict');
      expect(s.conflict?.merge.conflicts).toEqual([
        { path: 'priceCents', base: 20_000_000, mine: 22_000_000, theirs: 21_000_000 },
      ]);
      expect((await seed.get(id))?.data.priceCents).toBe(21_000_000); // nothing of B's was written yet
      await b.resolve({ priceCents: 'mine' });
      expect(b.getState().status).toBe('ready');
      expect((await seed.get(id))?.data).toMatchObject({ priceCents: 22_000_000, name: 'Nom de B' });
      await a.refresh();
      expect(a.getState().data?.priceCents).toBe(22_000_000);
    });

    it('can settle in favour of the other version', async () => {
      const { id, a, b, seed } = await setup();
      a.edit({ name: 'A' });
      b.edit({ name: 'B' });
      await a.flush();
      await b.flush();
      await b.resolve({ name: 'theirs' });
      expect((await seed.get(id))?.data.name).toBe('A');
      expect(b.getState().pending).toBe(false);
    });

    it('lets the user keep the work when the simulation was trashed elsewhere', async () => {
      const { id, a, b, seed } = await setup();
      const cur = (await seed.get(id))!;
      expect((await seed.softDelete(id, cur.rev, 'y')).ok).toBe(true);
      b.edit({ name: 'Travail de B' });
      await b.flush();
      expect(b.getState().status).toBe('deleted');
      await b.restoreAndKeep();
      expect(b.getState().status).toBe('ready');
      const stored = await seed.get(id);
      expect(stored?.deletedAt).toBeNull();
      expect(stored?.data.name).toBe('Travail de B');
      await a.refresh();
      expect(a.getState().status).toBe('ready');
      expect(a.getState().data?.name).toBe('Travail de B');
    });

    it('loses nothing when many devices edit different fields at once', async () => {
      const id = crypto.randomUUID();
      const seed = await make();
      await seed.putIfRev(id, 0, base(id), 'x');
      const devices = await Promise.all(Array.from({ length: 5 }, () => device(id)));
      const edits: Partial<SimulationInput>[] = [
        { name: 'N' },
        { notes: 'note' },
        { priceCents: 1 },
        { worksCents: 2 },
        { contributionCents: 3 },
      ];
      devices.forEach((d, i) => d.edit(edits[i]!));
      await Promise.all(devices.map((d) => d.flush()));
      await Promise.all(devices.map((d) => d.refresh()));
      const final = (await seed.get(id))!.data;
      expect(final).toMatchObject({
        name: 'N',
        notes: 'note',
        priceCents: 1,
        worksCents: 2,
        contributionCents: 3,
      });
      for (const d of devices) {
        expect(d.getState().status).toBe('ready');
        expect(d.getState().data).toEqual(final);
        expect(d.getState().pending).toBe(false);
      }
    });

    it('does not write an invalid edit', async () => {
      const { id, a, seed } = await setup();
      const rev = (await seed.get(id))!.rev;
      a.edit({ priceCents: -5 });
      expect(a.getState().pending).toBe(false);
      await a.flush();
      expect((await seed.get(id))!.rev).toBe(rev);
    });
  });
}
