import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import type { ChangeEvent, StorageAdapter, StoreStatus } from './adapter';
import { CachedAdapter } from './cached';
import { NetworkError } from './errors';
import { Mirror } from './mirror';
import { sendPendingDrafts } from './draftsync';
import { SimulationSession } from './session';

/** A store that can be cut off: every call fails with `NetworkError` while `down`. */
class Flaky implements StorageAdapter {
  down = false;
  readonly capabilities;
  constructor(private readonly inner: StorageAdapter) {
    this.capabilities = inner.capabilities;
  }
  private guard<T>(job: () => Promise<T>) {
    if (this.down) return Promise.reject(new NetworkError('down'));
    return job();
  }
  status = async (): Promise<StoreStatus> => (this.down ? { state: 'unreachable' } : this.inner.status());
  upgradeData = () => this.guard(() => this.inner.upgradeData());
  readIssues = () => this.inner.readIssues();
  list = () => this.guard(() => this.inner.list());
  listDeleted = () => this.guard(() => this.inner.listDeleted());
  get = (id: string) => this.guard(() => this.inner.get(id));
  getDefaults = () => this.guard(() => this.inner.getDefaults());
  putIfRev: StorageAdapter['putIfRev'] = (...a) => this.guard(() => this.inner.putIfRev(...a));
  softDelete: StorageAdapter['softDelete'] = (...a) => this.guard(() => this.inner.softDelete(...a));
  restore: StorageAdapter['restore'] = (...a) => this.guard(() => this.inner.restore(...a));
  purge: StorageAdapter['purge'] = (...a) => this.guard(() => this.inner.purge(...a));
  putDefaultsIfRev: StorageAdapter['putDefaultsIfRev'] = (...a) =>
    this.guard(() => this.inner.putDefaultsIfRev(...a));
}

/**
 * Working without the database (SPEC §7.5), on any store: reads come from this device's copy, edits are kept as
 * drafts (also across a reload) and are merged into the database, field by field, when it is back.
 */
export function defineOfflineScenarios(label: string, make: () => Promise<StorageAdapter>) {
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
  let n = 0;
  /** One device: its own link to the store (cuttable), its own copy. `mirrorName` reopens the same copy. */
  const device = async (mirrorName = `mirror-${Date.now()}-${(n += 1)}`) => {
    const link = new Flaky(await make());
    const mirror = new Mirror(mirrorName);
    const cached = new CachedAdapter(link, mirror, async () => !link.down);
    const open = async (id: string) => {
      const s = new SimulationSession(cached, id, undefined, mirror);
      await s.load();
      // What the app does: announcements (including the "back online" one) go to the open simulation.
      cached.subscribe((e: ChangeEvent) => void s.onChange(e));
      return s;
    };
    return { link, mirror, mirrorName, cached, open };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));

  describe(`working offline (${label})`, () => {
    it('answers reads from the copy while the database is out of reach, and refuses writes', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      const d = await device();
      expect((await d.cached.get(id))?.data.name).toBe('Départ');
      expect((await d.cached.list()).map((s) => s.id)).toContain(id);
      d.link.down = true;
      expect((await d.cached.get(id))?.data.name).toBe('Départ');
      expect(d.cached.isOffline).toBe(true);
      expect((await d.cached.list()).map((s) => s.id)).toContain(id);
      await expect(d.cached.putIfRev(id, 1, base(id), 'x')).rejects.toBeInstanceOf(NetworkError);
      expect(await d.cached.get(crypto.randomUUID())).toBeNull();
    });

    it('does not keep showing offline what another device trashed or restored meanwhile', async () => {
      const store = await make();
      const [gone, back] = [crypto.randomUUID(), crypto.randomUUID()];
      await store.putIfRev(gone, 0, base(gone), 'x');
      await store.putIfRev(back, 0, base(back), 'x');
      const b = (await store.get(back))!;
      await store.softDelete(back, b.rev, 'x');
      const d = await device();
      await d.cached.list();
      await d.cached.listDeleted(); // this device has seen `gone` live and `back` in the trash
      // Elsewhere: `gone` goes to the trash, `back` comes out of it.
      const g = (await store.get(gone))!;
      await store.softDelete(gone, g.rev, 'y');
      const b2 = (await store.get(back))!;
      await store.restore(back, b2.rev, 'y');
      await d.cached.list();
      await d.cached.listDeleted();
      d.link.down = true;
      const live = (await d.cached.list()).map((s) => s.id);
      const trash = (await d.cached.listDeleted()).map((s) => s.id);
      expect(live).not.toContain(gone);
      expect(live).toContain(back);
      expect(trash).toContain(gone);
      expect(trash).not.toContain(back);
    });

    it('goes back online by itself and tells the listeners to read everything again', async () => {
      const d = await device();
      const heard: ChangeEvent[] = [];
      d.cached.subscribe((e) => heard.push(e));
      d.link.down = true;
      await d.cached.list();
      expect(d.cached.isOffline).toBe(true);
      d.link.down = false;
      await d.cached.check();
      expect(d.cached.isOffline).toBe(false);
      expect(heard).toContainEqual({ id: '*', rev: 0 });
    });

    it('refuses to delete for good while the database is out of reach, then forgets the copy when it does', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      await store.softDelete(id, 1, 'y');
      const d = await device();
      expect((await d.cached.listDeleted()).map((s) => s.id)).toContain(id);
      d.link.down = true;
      await expect(d.cached.purge(id, 2)).rejects.toBeInstanceOf(NetworkError);
      expect((await d.cached.listDeleted()).map((s) => s.id)).toContain(id); // still shown, from the copy
      d.link.down = false;
      await d.cached.check();
      expect(await d.cached.purge(id, 2)).toEqual({ ok: true });
      expect(await d.mirror.getSim(id)).toBeNull();
      expect(await store.get(id)).toBeNull();
    });

    it('keeps an offline edit as a draft and sends it when the database is back', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      const d = await device();
      const s = await d.open(id);
      d.link.down = true;
      s.edit({ name: 'Hors ligne' });
      await s.flush();
      expect(s.getState().unsent).toBe(true);
      expect((await store.get(id))?.data.name).toBe('Départ');
      expect((await d.mirror.get(id))?.data.name).toBe('Hors ligne');
      d.link.down = false;
      await d.cached.check();
      await settle();
      expect(s.getState().unsent).toBe(false);
      expect((await store.get(id))?.data.name).toBe('Hors ligne');
      expect(await d.mirror.get(id)).toBeNull();
    });

    it('finds the edits again after the page is reloaded offline, and sends them later', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      const first = await device();
      const s1 = await first.open(id);
      first.link.down = true;
      s1.edit({ priceCents: 25_000_000 });
      await s1.flush();
      // "Reload": a new session, a new link to the store, the same copy on this device.
      const again = await device(first.mirrorName);
      again.link.down = true;
      await again.cached.list(); // the page notices it is offline
      const s2 = await again.open(id);
      expect(s2.getState()).toMatchObject({ unsent: true, pending: true });
      expect(s2.getState().data?.priceCents).toBe(25_000_000);
      again.link.down = false;
      await again.cached.check();
      await settle();
      expect((await store.get(id))?.data.priceCents).toBe(25_000_000);
      expect(s2.getState().unsent).toBe(false);
    });

    it('merges an offline edit with what another device changed meanwhile', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      const d = await device();
      const s = await d.open(id);
      d.link.down = true;
      s.edit({ name: 'Mon nom' });
      await s.flush();
      const other = new SimulationSession(store, id);
      await other.load();
      other.edit({ priceCents: 30_000_000 });
      await other.flush();
      d.link.down = false;
      await d.cached.check();
      await settle();
      expect(s.getState().status).toBe('ready');
      expect((await store.get(id))?.data).toMatchObject({ name: 'Mon nom', priceCents: 30_000_000 });
      expect(s.getState().remote).toEqual(['priceCents']);
    });

    it('asks the user when the same field was changed offline and elsewhere', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      const d = await device();
      const s = await d.open(id);
      d.link.down = true;
      s.edit({ name: 'Hors ligne' });
      await s.flush();
      const other = new SimulationSession(store, id);
      await other.load();
      other.edit({ name: 'En ligne' });
      await other.flush();
      d.link.down = false;
      await d.cached.check();
      await settle();
      expect(s.getState().status).toBe('conflict');
      await s.resolve({ name: 'mine' });
      expect((await store.get(id))?.data.name).toBe('Hors ligne');
      expect(await d.mirror.get(id)).toBeNull();
    });

    it('sends the edits of a simulation that was closed before the database came back', async () => {
      const store = await make();
      const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
      await store.putIfRev(a, 0, base(a), 'x');
      await store.putIfRev(b, 0, base(b), 'x');
      const d = await device();
      const sa = await d.open(a);
      const sb = await d.open(b);
      d.link.down = true;
      sa.edit({ name: 'Éditée hors ligne' });
      await sa.flush();
      sb.edit({ priceCents: 31_000_000 });
      await sb.flush();
      // The user leaves both simulations: nothing is open any more, only the drafts remain.
      const later = await device(d.mirrorName);
      expect(await later.mirror.draftIds()).toHaveLength(2);
      later.link.down = true;
      await later.cached.list(); // the page notices the database is out of reach
      const stillDown = await sendPendingDrafts(later.cached, later.mirror);
      expect(stillDown.sent).toEqual([]);
      expect(stillDown.waiting.map((w) => w.reason)).toEqual(['offline', 'offline']);
      expect((await store.get(a))?.data.name).toBe('Départ');
      later.link.down = false;
      await later.cached.check();
      const report = await sendPendingDrafts(later.cached, later.mirror);
      expect([...report.sent].sort()).toEqual([a, b].sort());
      expect(report.waiting).toEqual([]);
      expect((await store.get(a))?.data.name).toBe('Éditée hors ligne');
      expect((await store.get(b))?.data.priceCents).toBe(31_000_000);
      expect(await later.mirror.draftIds()).toEqual([]);
      // Running it again changes nothing.
      expect(await sendPendingDrafts(later.cached, later.mirror)).toEqual({ sent: [], waiting: [] });
      expect((await store.get(a))?.rev).toBe(2);
    });

    it("merges a closed simulation's edits with what changed elsewhere, and keeps a real conflict for the user", async () => {
      const store = await make();
      const [merged, clash, trashed] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
      for (const id of [merged, clash, trashed]) await store.putIfRev(id, 0, base(id), 'x');
      const d = await device();
      const sessions = await Promise.all([merged, clash, trashed].map((id) => d.open(id)));
      d.link.down = true;
      sessions[0]!.edit({ name: 'Mon nom' });
      sessions[1]!.edit({ name: 'Mon nom' });
      sessions[2]!.edit({ name: 'Mon nom' });
      for (const s of sessions) await s.flush();
      // Meanwhile, elsewhere.
      for (const [id, patch] of [
        [merged, { priceCents: 40_000_000 }],
        [clash, { name: 'Leur nom' }],
      ] as const) {
        const other = new SimulationSession(store, id);
        await other.load();
        other.edit(patch);
        await other.flush();
      }
      const t = (await store.get(trashed))!;
      await store.softDelete(trashed, t.rev, 'y');
      const later = await device(d.mirrorName);
      later.link.down = false;
      await later.cached.check();
      const report = await sendPendingDrafts(later.cached, later.mirror);
      expect(report.sent).toEqual([merged]);
      expect(report.waiting.sort((x, y) => x.reason.localeCompare(y.reason))).toEqual(
        [
          { id: clash, reason: 'conflict' },
          { id: trashed, reason: 'deleted' },
        ].sort((x, y) => x.reason.localeCompare(y.reason)),
      );
      expect((await store.get(merged))?.data).toMatchObject({ name: 'Mon nom', priceCents: 40_000_000 });
      // The conflicting field is untouched in the database, and both drafts are still there, whole.
      expect((await store.get(clash))?.data.name).toBe('Leur nom');
      expect((await later.mirror.get(clash))?.data.name).toBe('Mon nom');
      expect((await later.mirror.get(trashed))?.data.name).toBe('Mon nom');
      // And the user still gets the usual choice by opening the simulation.
      const reopened = await later.open(clash);
      expect(reopened.getState().status).toBe('conflict');
      await reopened.resolve({ name: 'theirs' });
      expect((await store.get(clash))?.data.name).toBe('Leur nom');
      expect(await later.mirror.get(clash)).toBeNull();
    });

    it('drops the draft when the edits were undone before reconnecting', async () => {
      const store = await make();
      const id = crypto.randomUUID();
      await store.putIfRev(id, 0, base(id), 'x');
      const d = await device();
      const s = await d.open(id);
      d.link.down = true;
      s.edit({ name: 'Autre' });
      await s.flush();
      expect(await d.mirror.get(id)).not.toBeNull();
      s.edit({ name: 'Départ' });
      await s.flush();
      expect(s.getState().unsent).toBe(false);
      expect(await d.mirror.get(id)).toBeNull();
    });
  });
}
