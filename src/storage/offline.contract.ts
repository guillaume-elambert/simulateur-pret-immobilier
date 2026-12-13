import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import type { ChangeEvent, StorageAdapter } from './adapter';
import { CachedAdapter } from './cached';
import { NetworkError } from './errors';
import { Mirror } from './mirror';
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
  list = () => this.guard(() => this.inner.list());
  listDeleted = () => this.guard(() => this.inner.listDeleted());
  get = (id: string) => this.guard(() => this.inner.get(id));
  getDefaults = () => this.guard(() => this.inner.getDefaults());
  putIfRev: StorageAdapter['putIfRev'] = (...a) => this.guard(() => this.inner.putIfRev(...a));
  softDelete: StorageAdapter['softDelete'] = (...a) => this.guard(() => this.inner.softDelete(...a));
  restore: StorageAdapter['restore'] = (...a) => this.guard(() => this.inner.restore(...a));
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
