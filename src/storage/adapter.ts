import type { SharedDefaults, StoredDefaults } from '../domain/defaults';
import type { ReadFailure } from '../domain/format';
import type { SimulationInput, StoredSimulation } from '../domain/simulation';

export type PutResult =
  { ok: true; rev: number } | { ok: false; conflict: true; current: StoredSimulation | null };

/** Result of `purge`: gone (or already gone), or not done because the document is not, or no longer, the trashed one asked for. */
export type PurgeResult = { ok: true } | { ok: false; conflict: true; current: StoredSimulation | null };

export type PutDefaultsResult =
  { ok: true; rev: number } | { ok: false; conflict: true; current: StoredDefaults | null };

/** Something changed in the store: a document (`id`) reached revision `rev`; `id` `*` = resync everything. */
export interface ChangeEvent {
  id: string;
  rev: number;
}

/** A stored document this app version cannot show: written by a newer version, or not valid for its format. */
export interface ReadIssue {
  /** Document id (`defaults` for the common values). */
  id: string;
  reason: ReadFailure;
  trashed: boolean;
}

/**
 * Whether the store's layout is what this build expects (SPEC §7.3). Checked once at start-up, before any page reads:
 * - `ready`: layout and format match (a local database is upgraded by simply opening it).
 * - `needs_upgrade`: the layout is older than this build expects (`found` < `expected`); hosted databases need the
 *   administrator once, because the app only holds an access key (CLAUDE.md rule 8).
 * - `too_recent`: a newer build prepared this store; this one must not write to it (reload the app).
 * - `blocked`: another tab runs an older build and holds the local database; it must be closed for the upgrade.
 * - `invalid`: the connection works but is not usable (wrong key, tables missing).
 * - `failed`: the local database could not be opened or upgraded (the upgrade was rolled back, or the browser refuses
 *   IndexedDB: private mode, storage disabled).
 * - `unreachable`: no answer from the hosted database (the app then works from its local copy).
 */
export type StoreStatus =
  | { state: 'ready' }
  | { state: 'needs_upgrade'; found: number; expected: number }
  | { state: 'too_recent'; found: number | null; supported: number }
  | { state: 'blocked' }
  | { state: 'invalid'; problem: 'bad_key' | 'schema_missing' }
  | { state: 'failed'; reason: 'migration' | 'unavailable' }
  | { state: 'unreachable' };

/** Result of rewriting stored documents to the current data format. */
export interface UpgradeReport {
  upgraded: number;
  /** Documents that could not be upgraded (invalid for their format): left untouched. */
  failed: number;
}

export interface StorageAdapter {
  /** See `StoreStatus`. Never throws: a store that cannot be reached reports `unreachable`. */
  status(): Promise<StoreStatus>;
  /**
   * Rewrites every document stored in an older data format to the current one (SPEC §7.3, `dataVersion` + upcasters),
   * keeping its trash state and `updatedAt`. Idempotent; documents of a newer format or invalid ones are not touched.
   * Reading already upgrades on the fly, so this only makes the store itself catch up.
   */
  upgradeData(): Promise<UpgradeReport>;
  /** Documents the last reads could not show (not an error: the rest of the store works). */
  readIssues(): readonly ReadIssue[];
  readonly capabilities: { autoMigrate: boolean; realtime: boolean; atomicCas: boolean };
  list(): Promise<StoredSimulation[]>;
  get(id: string): Promise<StoredSimulation | null>;
  /** Compare-and-swap on `rev` (baseRev 0 = creation). Persists inputs only. */
  putIfRev(id: string, baseRev: number, data: SimulationInput, now: string): Promise<PutResult>;
  softDelete(id: string, baseRev: number, now: string): Promise<PutResult>;
  /**
   * Deletes a simulation for good, with its history. Only a simulation that is in the trash and still at `baseRev` is
   * deleted (a restored or edited one is reported as a conflict); one that is already gone counts as done. Nothing
   * can bring it back, so callers confirm with the user first.
   */
  purge(id: string, baseRev: number): Promise<PurgeResult>;
  /** Trash contents (soft-deleted simulations). */
  listDeleted(): Promise<StoredSimulation[]>;
  restore(id: string, baseRev: number, now: string): Promise<PutResult>;
  /** Common values shared by every simulation (ADR-018). Null until the user saves some. */
  getDefaults(): Promise<StoredDefaults | null>;
  /** Compare-and-swap on `rev` (baseRev 0 = creation). Inputs only. */
  putDefaultsIfRev(baseRev: number, data: SharedDefaults, now: string): Promise<PutDefaultsResult>;
  /**
   * Live changes made by other writers (other tabs, other devices), and also this adapter's own writes. Returns the
   * function that stops listening. Absent when the store cannot tell (the app then only sees changes on reload).
   * After a lost connection the adapter sends `{ id: '*' }` once it is back, so that listeners catch up.
   */
  subscribe?(onChange: (e: ChangeEvent) => void): () => void;
}

/** A store reached over a network: it can say whether it answers, which is what the offline mode relies on. */
export interface RemoteStorageAdapter extends StorageAdapter {
  /** Whether the database answers (a cheap request, no credentials). */
  ping(): Promise<boolean>;
}

export const isRemote = (a: StorageAdapter): a is RemoteStorageAdapter =>
  typeof (a as Partial<RemoteStorageAdapter>).ping === 'function';
