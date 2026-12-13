import type { IDBPDatabase } from 'idb';
import { CURRENT_FORMAT, readDefaults, readSimulation, type DataFormat } from '../domain/format';
import type { StoredDefaults } from '../domain/defaults';
import type { SimulationInput, StoredSimulation } from '../domain/simulation';
import { openVersioned, type IdbMigration } from './idb';

/**
 * What this device keeps of a hosted database (SPEC §7.5): a copy of what it last read (to show it offline) and the
 * edits that could not be sent yet (drafts). Inputs only, like the store itself (ADR-016): nothing derived is kept.
 * It is a cache, never the source of truth: the database wins, drafts are merged into it field by field.
 *
 * Everything read back goes through the data format (`readSimulation`), so a copy written by an older build is upgraded
 * on the fly. A record this build cannot read is skipped, never deleted: a draft in particular is the user's work.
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
  /** Data format of `data` and `base` (absent on drafts written before it existed: version 1). */
  dataVersion?: number;
}

export interface DraftStore {
  get(id: string): Promise<Draft | null>;
  put(draft: Draft): Promise<void>;
  delete(id: string): Promise<void>;
}

/** One copy per hosted database (by address): switching to another database never mixes the two. */
export const mirrorName = (url: string) => `simulateur-pret-immobilier-mirror:${url}`;

/** Layout history of the copy. Same rules as the local database: never edit a shipped entry, only add. */
export const MIRROR_MIGRATIONS: readonly IdbMigration[] = [
  {
    version: 1,
    description: 'sims (last read), meta (common values), drafts (edits not sent)',
    up(db) {
      db.createObjectStore('sims', { keyPath: 'id' });
      db.createObjectStore('meta');
      db.createObjectStore('drafts', { keyPath: 'id' });
    },
  },
];

export class Mirror implements DraftStore {
  private db: Promise<IDBPDatabase>;
  private readonly format: DataFormat;

  constructor(
    readonly name: string,
    options: { format?: DataFormat; migrations?: readonly IdbMigration[] } = {},
  ) {
    this.format = options.format ?? CURRENT_FORMAT;
    this.db = openVersioned(name, options.migrations ?? MIRROR_MIGRATIONS);
    this.db.catch(() => undefined); // each call reports it; the cache is optional
  }

  /** A cached row in the current format, or null when this build cannot read it (it is left in place). */
  private decode(row: StoredSimulation): StoredSimulation | null {
    const r = readSimulation(row.data, row.dataVersion, this.format);
    return r.ok ? { ...row, dataVersion: this.format.version, data: r.data } : null;
  }

  async putSims(sims: readonly StoredSimulation[]) {
    const tx = (await this.db).transaction('sims', 'readwrite');
    for (const s of sims) {
      // Never go back in time: a read that raced a newer write must not overwrite it.
      const cur = (await tx.store.get(s.id)) as StoredSimulation | undefined;
      if (!cur || cur.rev <= s.rev) await tx.store.put({ ...s, dataVersion: this.format.version });
    }
    await tx.done;
  }

  /**
   * After a full read of the live list (or of the trash), what the database no longer lists there is gone from it
   * (trashed, restored or deleted elsewhere): the copy must not keep showing it as it was.
   */
  async prune(trashed: boolean, keep: readonly string[]) {
    const tx = (await this.db).transaction('sims', 'readwrite');
    const keepSet = new Set(keep);
    for (const row of (await tx.store.getAll()) as StoredSimulation[]) {
      if (!!row.deletedAt === trashed && !keepSet.has(row.id)) await tx.store.delete(row.id);
    }
    await tx.done;
  }

  /** Forgets one simulation (deleted for good). */
  async deleteSim(id: string) {
    await (await this.db).delete('sims', id);
  }

  async getSim(id: string) {
    const row = ((await (await this.db).get('sims', id)) as StoredSimulation | undefined) ?? null;
    return row ? this.decode(row) : null;
  }

  async allSims() {
    const rows = (await (await this.db).getAll('sims')) as StoredSimulation[];
    return rows.map((r) => this.decode(r)).filter((s): s is StoredSimulation => s !== null);
  }

  async putDefaults(d: StoredDefaults) {
    const db = await this.db;
    const cur = (await db.get('meta', 'defaults')) as StoredDefaults | undefined;
    if (!cur || cur.rev <= d.rev)
      await db.put('meta', { ...d, dataVersion: this.format.version }, 'defaults');
  }

  async getDefaults() {
    const rec = (await (await this.db).get('meta', 'defaults')) as
      (StoredDefaults & { dataVersion?: number }) | undefined;
    if (!rec) return null;
    const r = readDefaults(rec.data, rec.dataVersion ?? 1, this.format);
    return r.ok ? { rev: rec.rev, updatedAt: rec.updatedAt, data: r.data } : null;
  }

  async get(id: string) {
    const d = ((await (await this.db).get('drafts', id)) as Draft | undefined) ?? null;
    if (!d) return null;
    const v = d.dataVersion ?? 1;
    const data = readSimulation(d.data, v, this.format);
    const base = readSimulation(d.base, v, this.format);
    // Unreadable (a format this build does not know): keep it on disk, do not offer it.
    return data.ok && base.ok
      ? { ...d, data: data.data, base: base.data, dataVersion: this.format.version }
      : null;
  }

  async put(draft: Draft) {
    await (await this.db).put('drafts', { ...draft, dataVersion: this.format.version });
  }

  async delete(id: string) {
    await (await this.db).delete('drafts', id);
  }

  async draftCount() {
    return (await this.db).count('drafts');
  }

  /** Every simulation with edits not sent yet, including a draft this build cannot read (it stays, untouched). */
  async draftIds() {
    return (await (await this.db).getAllKeys('drafts')).map(String);
  }

  /** Closes the connection. */
  async close() {
    (await this.db).close();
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
