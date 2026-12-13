import { openDB, type IDBPDatabase } from 'idb';
import {
  DATA_VERSION,
  SimulationInputSchema,
  type SimulationInput,
  type StoredSimulation,
} from '../domain/simulation';
import { SharedDefaultsSchema, type SharedDefaults, type StoredDefaults } from '../domain/defaults';
import type { ChangeEvent, PutDefaultsResult, PutResult, StorageAdapter } from './adapter';

export class LocalAdapter implements StorageAdapter {
  readonly capabilities = { autoMigrate: true, realtime: false, atomicCas: true };
  private db: Promise<IDBPDatabase>;
  /** Other tabs of this browser on the same database hear about every write (BroadcastChannel). */
  private channel: BroadcastChannel | null;
  private channelName: string;

  constructor(name = 'simulateur') {
    this.channelName = `sp-changes:${name}`;
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(this.channelName);
    this.db = openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('meta');
        db.createObjectStore('simulations', { keyPath: 'id' });
      },
    });
  }

  private announce(id: string, rev: number) {
    this.channel?.postMessage({ id, rev } satisfies ChangeEvent);
  }

  subscribe(onChange: (e: ChangeEvent) => void) {
    // A channel object never hears its own messages: listening on a second one also reports this tab's own writes.
    const heard = new BroadcastChannel(this.channelName);
    heard.onmessage = (m: MessageEvent<ChangeEvent>) => onChange(m.data);
    return () => heard.close();
  }

  async list() {
    return ((await (await this.db).getAll('simulations')) as StoredSimulation[]).filter((s) => !s.deletedAt);
  }

  async get(id: string) {
    return ((await (await this.db).get('simulations', id)) as StoredSimulation | undefined) ?? null;
  }

  async putIfRev(id: string, baseRev: number, data: SimulationInput, now: string): Promise<PutResult> {
    // Strict parse: anything that is not an input (e.g. a computed field) throws and is never written.
    const clean = SimulationInputSchema.parse(data);
    const db = await this.db;
    const tx = db.transaction('simulations', 'readwrite');
    const cur = (await tx.store.get(id)) as StoredSimulation | undefined;
    if ((cur?.rev ?? 0) !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: cur ?? null };
    }
    const rev = baseRev + 1;
    await tx.store.put({
      id,
      rev,
      dataVersion: DATA_VERSION,
      updatedAt: now,
      deletedAt: null,
      data: clean,
    } satisfies StoredSimulation);
    await tx.done;
    this.announce(id, rev);
    return { ok: true, rev };
  }

  async softDelete(id: string, baseRev: number, now: string): Promise<PutResult> {
    const db = await this.db;
    const tx = db.transaction('simulations', 'readwrite');
    const cur = (await tx.store.get(id)) as StoredSimulation | undefined;
    if (!cur || cur.rev !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: cur ?? null };
    }
    const rev = baseRev + 1;
    await tx.store.put({ ...cur, rev, deletedAt: now, updatedAt: now });
    await tx.done;
    this.announce(id, rev);
    return { ok: true, rev };
  }

  async listDeleted() {
    return ((await (await this.db).getAll('simulations')) as StoredSimulation[]).filter((s) => s.deletedAt);
  }

  async restore(id: string, baseRev: number, now: string): Promise<PutResult> {
    const db = await this.db;
    const tx = db.transaction('simulations', 'readwrite');
    const cur = (await tx.store.get(id)) as StoredSimulation | undefined;
    if (!cur || cur.rev !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: cur ?? null };
    }
    const rev = baseRev + 1;
    await tx.store.put({ ...cur, rev, deletedAt: null, updatedAt: now });
    await tx.done;
    this.announce(id, rev);
    return { ok: true, rev };
  }

  async getDefaults() {
    return ((await (await this.db).get('meta', 'defaults')) as StoredDefaults | undefined) ?? null;
  }

  async putDefaultsIfRev(baseRev: number, data: SharedDefaults, now: string): Promise<PutDefaultsResult> {
    const clean = SharedDefaultsSchema.parse(data); // strict: only common inputs are ever written
    const db = await this.db;
    const tx = db.transaction('meta', 'readwrite');
    const cur = (await tx.store.get('defaults')) as StoredDefaults | undefined;
    if ((cur?.rev ?? 0) !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: cur ?? null };
    }
    const rev = baseRev + 1;
    await tx.store.put({ rev, updatedAt: now, data: clean } satisfies StoredDefaults, 'defaults');
    await tx.done;
    this.announce('defaults', rev);
    return { ok: true, rev };
  }
}
