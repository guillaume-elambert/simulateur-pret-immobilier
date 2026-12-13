import { openDB, type IDBPDatabase } from 'idb';
import type { StoredDefaults } from '../domain/defaults';
import type { SimulationInput, StoredSimulation } from '../domain/simulation';

/**
 * What this device keeps of a hosted database (SPEC §7.5): a copy of what it last read (to show it offline) and the
 * edits that could not be sent yet (drafts). Inputs only, like the store itself (ADR-016): nothing derived is kept.
 * It is a cache, never the source of truth: the database wins, drafts are merged into it field by field.
 */
export interface Draft {
  id: string;
  /** What the user has on screen. */
  data: SimulationInput;
  /** The last version known from the database when the draft began: the base of the three-way merge. */
  base: SimulationInput;
  /** The database revision `base` had. */
  rev: number;
  savedAt: string;
}

export interface DraftStore {
  get(id: string): Promise<Draft | null>;
  put(draft: Draft): Promise<void>;
  delete(id: string): Promise<void>;
}

/** One copy per hosted database (by address): switching to another database never mixes the two. */
export const mirrorName = (url: string) => `simulateur-pret-immobilier-mirror:${url}`;

export class Mirror implements DraftStore {
  private db: Promise<IDBPDatabase>;

  constructor(readonly name: string) {
    this.db = openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('sims', { keyPath: 'id' });
        db.createObjectStore('meta');
        db.createObjectStore('drafts', { keyPath: 'id' });
      },
    });
  }

  async putSims(sims: readonly StoredSimulation[]) {
    const tx = (await this.db).transaction('sims', 'readwrite');
    for (const s of sims) {
      // Never go back in time: a read that raced a newer write must not overwrite it.
      const cur = (await tx.store.get(s.id)) as StoredSimulation | undefined;
      if (!cur || cur.rev <= s.rev) await tx.store.put(s);
    }
    await tx.done;
  }

  async getSim(id: string) {
    return ((await (await this.db).get('sims', id)) as StoredSimulation | undefined) ?? null;
  }

  async allSims() {
    return (await (await this.db).getAll('sims')) as StoredSimulation[];
  }

  async putDefaults(d: StoredDefaults) {
    const db = await this.db;
    const cur = (await db.get('meta', 'defaults')) as StoredDefaults | undefined;
    if (!cur || cur.rev <= d.rev) await db.put('meta', d, 'defaults');
  }

  async getDefaults() {
    return ((await (await this.db).get('meta', 'defaults')) as StoredDefaults | undefined) ?? null;
  }

  async get(id: string) {
    return ((await (await this.db).get('drafts', id)) as Draft | undefined) ?? null;
  }

  async put(draft: Draft) {
    await (await this.db).put('drafts', draft);
  }

  async delete(id: string) {
    await (await this.db).delete('drafts', id);
  }

  async draftCount() {
    return (await this.db).count('drafts');
  }

  /** Closes and deletes the whole copy. */
  async destroy() {
    (await this.db).close();
    await new Promise<void>((resolve) => {
      const r = indexedDB.deleteDatabase(this.name);
      r.onsuccess = r.onerror = r.onblocked = () => resolve();
    });
  }
}
