import type { SharedDefaults, StoredDefaults } from '../domain/defaults';
import type { SimulationInput, StoredSimulation } from '../domain/simulation';

export type PutResult =
  { ok: true; rev: number } | { ok: false; conflict: true; current: StoredSimulation | null };

export type PutDefaultsResult =
  { ok: true; rev: number } | { ok: false; conflict: true; current: StoredDefaults | null };

/** Something changed in the store: a document (`id`) reached revision `rev`; `id` `*` = resync everything. */
export interface ChangeEvent {
  id: string;
  rev: number;
}

export interface StorageAdapter {
  readonly capabilities: { autoMigrate: boolean; realtime: boolean; atomicCas: boolean };
  list(): Promise<StoredSimulation[]>;
  get(id: string): Promise<StoredSimulation | null>;
  /** Compare-and-swap on `rev` (baseRev 0 = creation). Persists inputs only. */
  putIfRev(id: string, baseRev: number, data: SimulationInput, now: string): Promise<PutResult>;
  softDelete(id: string, baseRev: number, now: string): Promise<PutResult>;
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
