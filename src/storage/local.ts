import type { IDBPDatabase } from 'idb';
import { CURRENT_FORMAT, readDefaults, readSimulation, type DataFormat } from '../domain/format';
import { SharedDefaultsSchema, type SharedDefaults, type StoredDefaults } from '../domain/defaults';
import { SimulationInputSchema, type SimulationInput, type StoredSimulation } from '../domain/simulation';
import type {
  ChangeEvent,
  PutDefaultsResult,
  PurgeResult,
  PutResult,
  ReadIssue,
  StorageAdapter,
  StoreStatus,
  UpgradeReport,
} from './adapter';
import { MigrationFailedError, SchemaTooRecentError, UnreadableDataError } from './errors';
import { latestVersion, openVersioned, type IdbMigration } from './idb';

/**
 * Layout of the local database, one entry per version (ADR-006). Never edit a shipped entry: add the next one.
 * Entries must be additive (a migration never drops a store that holds user data).
 */
export const LOCAL_MIGRATIONS: readonly IdbMigration[] = [
  {
    version: 1,
    description: 'simulations (keyed by id) and meta (common values)',
    up(db) {
      db.createObjectStore('meta');
      db.createObjectStore('simulations', { keyPath: 'id' });
    },
  },
];

export interface LocalOptions {
  /** Data format read and written (default: the app's). Tests inject older or newer histories. */
  format?: DataFormat;
  /** Layout history (default: `LOCAL_MIGRATIONS`). */
  migrations?: readonly IdbMigration[];
}

/** What the meta store holds for the common values; `dataVersion` is absent on records written before it existed. */
type DefaultsRecord = StoredDefaults & { dataVersion?: number };

/** Local mode: IndexedDB, opened (and upgraded) by `openVersioned`. */
export class LocalAdapter implements StorageAdapter {
  readonly capabilities = { autoMigrate: true, realtime: false, atomicCas: true };
  private db: Promise<IDBPDatabase>;
  /** Other tabs of this browser on the same database hear about every write (BroadcastChannel). */
  private channel: BroadcastChannel | null;
  private channelName: string;
  private readonly format: DataFormat;
  private readonly migrations: readonly IdbMigration[];
  private issues = new Map<string, ReadIssue>();
  private blocked = false;
  private superseded = false;
  private onBlocked: () => void = () => undefined;
  private blockedSignal = new Promise<void>((resolve) => (this.onBlocked = resolve));

  constructor(
    private readonly name = 'simulateur',
    options: LocalOptions = {},
  ) {
    this.format = options.format ?? CURRENT_FORMAT;
    this.migrations = options.migrations ?? LOCAL_MIGRATIONS;
    this.channelName = `sp-changes:${name}`;
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(this.channelName);
    this.db = openVersioned(name, this.migrations, {
      onBlocked: () => {
        this.blocked = true;
        this.onBlocked();
      },
      onSuperseded: () => {
        this.superseded = true;
        window.dispatchEvent(new CustomEvent('sp:store-superseded'));
      },
    });
    // The failure is reported by `status()` (and by every call); this only keeps it from being "unhandled".
    this.db.catch(() => undefined);
  }

  async status(): Promise<StoreStatus> {
    if (this.superseded)
      return { state: 'too_recent', found: null, supported: latestVersion(this.migrations) };
    try {
      const outcome = await Promise.race([
        this.db.then(() => 'open' as const),
        this.blockedSignal.then(() => 'blocked' as const),
      ]);
      return outcome === 'blocked' && !(await this.isOpen()) ? { state: 'blocked' } : { state: 'ready' };
    } catch (e) {
      if (e instanceof SchemaTooRecentError) {
        return { state: 'too_recent', found: e.found, supported: e.supported };
      }
      return { state: 'failed', reason: e instanceof MigrationFailedError ? 'migration' : 'unavailable' };
    }
  }

  private async isOpen() {
    return Promise.race([
      this.db.then(() => true),
      new Promise<boolean>((r) => setTimeout(() => r(false), 0)),
    ]);
  }

  /** Closes the connection (a newer build or a test can then upgrade the database). */
  async close() {
    (await this.db).close();
    this.channel?.close();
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

  readIssues(): readonly ReadIssue[] {
    return [...this.issues.values()];
  }

  /** A stored row in the current format, or null (and a recorded issue) when this build cannot read it. */
  private decode(row: StoredSimulation): StoredSimulation | null {
    const r = readSimulation(row.data, row.dataVersion, this.format);
    if (!r.ok) {
      this.issues.set(row.id, { id: row.id, reason: r.reason, trashed: !!row.deletedAt });
      return null;
    }
    this.issues.delete(row.id);
    return { ...row, dataVersion: this.format.version, data: r.data };
  }

  private async rows() {
    return (await (await this.db).getAll('simulations')) as StoredSimulation[];
  }

  private async decodeAll(trashed: boolean) {
    for (const [id, issue] of this.issues) if (issue.trashed === trashed) this.issues.delete(id);
    const out: StoredSimulation[] = [];
    for (const row of await this.rows()) {
      if (!!row.deletedAt !== trashed) continue;
      const s = this.decode(row);
      if (s) out.push(s);
    }
    return out;
  }

  list() {
    return this.decodeAll(false);
  }

  listDeleted() {
    return this.decodeAll(true);
  }

  async get(id: string) {
    const row = ((await (await this.db).get('simulations', id)) as StoredSimulation | undefined) ?? null;
    return row ? this.decode(row) : null;
  }

  /** The current row of `id` for a write: null when none; throws when it exists but this build cannot read it. */
  private current(row: StoredSimulation | undefined): StoredSimulation | null {
    if (!row) return null;
    const s = this.decode(row);
    if (!s) throw new UnreadableDataError(row.id, this.issues.get(row.id)?.reason ?? 'invalid');
    return s;
  }

  async putIfRev(id: string, baseRev: number, data: SimulationInput, now: string): Promise<PutResult> {
    // Strict parse: anything that is not an input (e.g. a computed field) throws and is never written.
    const clean = SimulationInputSchema.parse(data);
    const db = await this.db;
    const tx = db.transaction('simulations', 'readwrite');
    const raw = (await tx.store.get(id)) as StoredSimulation | undefined;
    if ((raw?.rev ?? 0) !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: this.decodeOrNull(raw) };
    }
    if (raw) this.current(raw); // refuse to overwrite what this build cannot read
    const rev = baseRev + 1;
    await tx.store.put({
      id,
      rev,
      dataVersion: this.format.version,
      updatedAt: now,
      deletedAt: null,
      data: clean,
    } satisfies StoredSimulation);
    await tx.done;
    this.announce(id, rev);
    return { ok: true, rev };
  }

  private decodeOrNull(row: StoredSimulation | undefined) {
    return row ? this.decode(row) : null;
  }

  /** Soft delete and restore: the same compare-and-swap, moving the row in or out of the trash. */
  private async setTrashed(id: string, baseRev: number, now: string, trashed: boolean): Promise<PutResult> {
    const db = await this.db;
    const tx = db.transaction('simulations', 'readwrite');
    const raw = (await tx.store.get(id)) as StoredSimulation | undefined;
    if (!raw || raw.rev !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: this.decodeOrNull(raw) };
    }
    const cur = this.current(raw);
    const rev = baseRev + 1;
    await tx.store.put({ ...cur!, rev, deletedAt: trashed ? now : null, updatedAt: now });
    await tx.done;
    this.announce(id, rev);
    return { ok: true, rev };
  }

  softDelete(id: string, baseRev: number, now: string) {
    return this.setTrashed(id, baseRev, now, true);
  }

  restore(id: string, baseRev: number, now: string) {
    return this.setTrashed(id, baseRev, now, false);
  }

  async purge(id: string, baseRev: number): Promise<PurgeResult> {
    const db = await this.db;
    const tx = db.transaction('simulations', 'readwrite');
    const raw = (await tx.store.get(id)) as StoredSimulation | undefined;
    if (!raw) {
      await tx.done;
      return { ok: true };
    }
    if (raw.rev !== baseRev || !raw.deletedAt) {
      await tx.done;
      return { ok: false, conflict: true, current: this.decodeOrNull(raw) };
    }
    await tx.store.delete(id);
    await tx.done;
    this.issues.delete(id);
    this.announce(id, baseRev + 1);
    return { ok: true };
  }

  private decodeDefaults(rec: DefaultsRecord | undefined): StoredDefaults | null {
    if (!rec) return null;
    const r = readDefaults(rec.data, rec.dataVersion ?? 1, this.format);
    if (!r.ok) {
      this.issues.set('defaults', { id: 'defaults', reason: r.reason, trashed: false });
      return null;
    }
    this.issues.delete('defaults');
    return { rev: rec.rev, updatedAt: rec.updatedAt, data: r.data };
  }

  async getDefaults() {
    return this.decodeDefaults((await (await this.db).get('meta', 'defaults')) as DefaultsRecord | undefined);
  }

  async putDefaultsIfRev(baseRev: number, data: SharedDefaults, now: string): Promise<PutDefaultsResult> {
    const clean = SharedDefaultsSchema.parse(data); // strict: only common inputs are ever written
    const db = await this.db;
    const tx = db.transaction('meta', 'readwrite');
    const raw = (await tx.store.get('defaults')) as DefaultsRecord | undefined;
    if ((raw?.rev ?? 0) !== baseRev) {
      await tx.done;
      return { ok: false, conflict: true, current: this.decodeDefaults(raw) };
    }
    if (raw && !this.decodeDefaults(raw)) throw new UnreadableDataError('defaults', 'invalid');
    const rev = baseRev + 1;
    await tx.store.put(
      { rev, updatedAt: now, dataVersion: this.format.version, data: clean } satisfies DefaultsRecord,
      'defaults',
    );
    await tx.done;
    this.announce('defaults', rev);
    return { ok: true, rev };
  }

  async upgradeData(): Promise<UpgradeReport> {
    const db = await this.db;
    const tx = db.transaction(['simulations', 'meta'], 'readwrite');
    const report: UpgradeReport = { upgraded: 0, failed: 0 };
    const changed: ChangeEvent[] = [];
    for (const row of (await tx.objectStore('simulations').getAll()) as StoredSimulation[]) {
      if (row.dataVersion >= this.format.version) continue;
      const r = readSimulation(row.data, row.dataVersion, this.format);
      if (!r.ok) {
        report.failed += 1;
        continue;
      }
      const rev = row.rev + 1;
      await tx
        .objectStore('simulations')
        .put({ ...row, rev, dataVersion: this.format.version, data: r.data });
      changed.push({ id: row.id, rev });
      report.upgraded += 1;
    }
    const d = (await tx.objectStore('meta').get('defaults')) as DefaultsRecord | undefined;
    if (d && (d.dataVersion ?? 1) < this.format.version) {
      const r = readDefaults(d.data, d.dataVersion ?? 1, this.format);
      if (r.ok) {
        const rev = d.rev + 1;
        await tx
          .objectStore('meta')
          .put({ ...d, rev, dataVersion: this.format.version, data: r.data }, 'defaults');
        changed.push({ id: 'defaults', rev });
        report.upgraded += 1;
      } else report.failed += 1;
    }
    await tx.done;
    for (const c of changed) this.announce(c.id, c.rev);
    return report;
  }
}
