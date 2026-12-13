import { DATA_VERSION, type SimulationInput } from '../domain/simulation';
import type { SharedDefaults } from '../domain/defaults';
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
import { NetworkError } from './errors';
import type { Mirror } from './mirror';

const PROBE_EVERY_MS = 5_000;
const STATUS_WAIT_MS = 4_000;

/**
 * A hosted store seen through this device's copy (SPEC §7.5): what it reads from the database it also keeps, and when
 * the database cannot be reached it answers from the copy. Writes are never faked: offline they fail with
 * `NetworkError`, and the open simulation keeps its edits as a draft (`SimulationSession`) to send when the database
 * is back. When it is, listeners get `{ id: '*' }` so that everything is read again and the drafts are merged.
 */
export class CachedAdapter implements StorageAdapter {
  readonly capabilities;
  private offline = false;
  private statusListeners = new Set<(offline: boolean) => void>();
  private feedListeners = new Set<(e: ChangeEvent) => void>();
  private stopRemoteFeed: (() => void) | null = null;
  private probe: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly remote: StorageAdapter,
    private readonly mirror: Mirror,
    /** Answers whether the database can be reached (a cheap request). */
    private readonly ping: () => Promise<boolean>,
  ) {
    this.capabilities = remote.capabilities;
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', () => this.setOffline(true));
      window.addEventListener('online', () => void this.check());
    }
  }

  get isOffline() {
    return this.offline;
  }

  onStatus(fn: (offline: boolean) => void) {
    this.statusListeners.add(fn);
    return () => void this.statusListeners.delete(fn);
  }

  private setOffline(value: boolean) {
    if (value === this.offline) return;
    this.offline = value;
    for (const l of this.statusListeners) l(value);
    if (value) {
      this.probe ??= setInterval(() => void this.check(), PROBE_EVERY_MS);
    } else {
      if (this.probe) clearInterval(this.probe);
      this.probe = null;
      // Back: anything may have changed while away, and drafts are waiting.
      for (const l of this.feedListeners) l({ id: '*', rev: 0 });
    }
  }

  /** Asks the database whether it can be reached, and updates the state. */
  async check() {
    this.setOffline(!(await this.ping().catch(() => false)));
  }

  private async read<T>(
    fromRemote: () => Promise<T>,
    fromMirror: () => Promise<T>,
    keep: (v: T) => Promise<void>,
  ) {
    if (this.offline) return fromMirror();
    try {
      const v = await fromRemote();
      this.setOffline(false);
      await keep(v).catch(() => undefined);
      return v;
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      this.setOffline(true);
      return fromMirror();
    }
  }

  private async write<T>(job: () => Promise<T>): Promise<T> {
    if (this.offline) throw new NetworkError('offline');
    try {
      const v = await job();
      this.setOffline(false);
      return v;
    } catch (e) {
      if (e instanceof NetworkError) this.setOffline(true);
      throw e;
    }
  }

  async status(): Promise<StoreStatus> {
    if (this.offline) return { state: 'unreachable' };
    // A server that never answers must not hold the whole start-up: after a few seconds, work from the local copy.
    const slow = new Promise<StoreStatus>((resolve) =>
      setTimeout(() => resolve({ state: 'unreachable' }), STATUS_WAIT_MS),
    );
    const s = await Promise.race([this.remote.status(), slow]);
    if (s.state === 'unreachable') this.setOffline(true);
    return s;
  }

  /** Upgrading the stored format needs the database: offline, it waits for the next start. */
  async upgradeData(): Promise<UpgradeReport> {
    if (this.offline) return { upgraded: 0, failed: 0 };
    try {
      return await this.remote.upgradeData();
    } catch (e) {
      if (e instanceof NetworkError) {
        this.setOffline(true);
        return { upgraded: 0, failed: 0 };
      }
      throw e;
    }
  }

  readIssues(): readonly ReadIssue[] {
    return this.remote.readIssues();
  }

  list() {
    return this.read(
      () => this.remote.list(),
      async () => (await this.mirror.allSims()).filter((s) => !s.deletedAt),
      async (v) => {
        await this.mirror.putSims(v);
        await this.mirror.prune(
          false,
          v.map((s) => s.id),
        );
      },
    );
  }

  listDeleted() {
    return this.read(
      () => this.remote.listDeleted(),
      async () => (await this.mirror.allSims()).filter((s) => s.deletedAt),
      async (v) => {
        await this.mirror.putSims(v);
        await this.mirror.prune(
          true,
          v.map((s) => s.id),
        );
      },
    );
  }

  get(id: string) {
    return this.read(
      () => this.remote.get(id),
      () => this.mirror.getSim(id),
      async (v) => {
        if (v) await this.mirror.putSims([v]);
      },
    );
  }

  getDefaults() {
    return this.read(
      () => this.remote.getDefaults(),
      () => this.mirror.getDefaults(),
      async (v) => {
        if (v) await this.mirror.putDefaults(v);
      },
    );
  }

  async putIfRev(id: string, baseRev: number, data: SimulationInput, now: string): Promise<PutResult> {
    const r = await this.write(() => this.remote.putIfRev(id, baseRev, data, now));
    if (r.ok) {
      await this.mirror
        .putSims([{ id, rev: r.rev, dataVersion: DATA_VERSION, updatedAt: now, deletedAt: null, data }])
        .catch(() => undefined);
    } else if (r.current) await this.mirror.putSims([r.current]).catch(() => undefined);
    return r;
  }

  private async remember(id: string) {
    const s = await this.remote.get(id).catch(() => null);
    if (s) await this.mirror.putSims([s]).catch(() => undefined);
  }

  async softDelete(id: string, baseRev: number, now: string): Promise<PutResult> {
    const r = await this.write(() => this.remote.softDelete(id, baseRev, now));
    if (r.ok) await this.remember(id);
    return r;
  }

  async restore(id: string, baseRev: number, now: string): Promise<PutResult> {
    const r = await this.write(() => this.remote.restore(id, baseRev, now));
    if (r.ok) await this.remember(id);
    return r;
  }

  async purge(id: string, baseRev: number): Promise<PurgeResult> {
    const r = await this.write(() => this.remote.purge(id, baseRev));
    if (r.ok) {
      await this.mirror.deleteSim(id).catch(() => undefined);
      await this.mirror.delete(id).catch(() => undefined); // an edit kept for it has nowhere to go any more
    } else if (r.current) await this.mirror.putSims([r.current]).catch(() => undefined);
    return r;
  }

  async putDefaultsIfRev(baseRev: number, data: SharedDefaults, now: string): Promise<PutDefaultsResult> {
    const r = await this.write(() => this.remote.putDefaultsIfRev(baseRev, data, now));
    if (r.ok) await this.mirror.putDefaults({ rev: r.rev, updatedAt: now, data }).catch(() => undefined);
    else if (r.current) await this.mirror.putDefaults(r.current).catch(() => undefined);
    return r;
  }

  subscribe(onChange: (e: ChangeEvent) => void) {
    this.feedListeners.add(onChange);
    if (!this.stopRemoteFeed && this.remote.subscribe) {
      this.stopRemoteFeed = this.remote.subscribe((e) => {
        // An announcement means the stream is alive: the database is reachable.
        if (this.offline) this.setOffline(false);
        for (const l of this.feedListeners) l(e);
      });
    }
    return () => {
      this.feedListeners.delete(onChange);
      if (this.feedListeners.size === 0) {
        this.stopRemoteFeed?.();
        this.stopRemoteFeed = null;
      }
    };
  }
}
