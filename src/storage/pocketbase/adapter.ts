import { CURRENT_FORMAT, readDefaults, readSimulation, type DataFormat } from '../../domain/format';
import { SimulationInputSchema, type SimulationInput, type StoredSimulation } from '../../domain/simulation';
import { SharedDefaultsSchema, type SharedDefaults, type StoredDefaults } from '../../domain/defaults';
import type {
  ChangeEvent,
  PutDefaultsResult,
  PurgeResult,
  PutResult,
  ReadIssue,
  RemoteStorageAdapter,
  StoreStatus,
  UpgradeReport,
} from '../adapter';
import { NetworkError, UnreadableDataError } from '../errors';
import { call, detailOf, keyHeaders, PocketBaseError } from './client';
import { connectRealtime } from './realtime';
import { DEFAULTS_KEY, DOCS, PROBE_KEY, REVISIONS, SCHEMA_VERSION, type DocKind } from './schema';

/** A `sp_docs` row as PocketBase returns it. */
interface DocRecord {
  id: string;
  key: string;
  kind: DocKind;
  rev: number;
  dataVersion: number;
  data: unknown;
  deleted: boolean;
  deletedAt: string;
  stamp: string;
}

const PAGE = 200;
/** History entries removed per `/api/batch` request (PocketBase's default limit is 50). */
const BATCH_DELETES = 25;
const SAFE_KEY = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * StorageAdapter on a PocketBase instance prepared by `provision` (ADR-010). Every write is a compare-and-swap on
 * `rev` done in ONE transaction (`/api/batch`: journal row + document update), arbitrated by `UNIQUE(docId, rev)` and
 * by the update rule. Inputs only: data goes through the same strict schemas as the local adapter.
 */
export class PocketBaseAdapter implements RemoteStorageAdapter {
  readonly capabilities = { autoMigrate: true, realtime: true, atomicCas: true };
  /** PocketBase record id of each document key (they differ: our keys are UUIDs, PocketBase ids are 15 characters). */
  private recordIds = new Map<string, string>();

  private readonly format: DataFormat;
  private readonly schemaVersion: number;
  private issues = new Map<string, ReadIssue>();

  constructor(
    private readonly base: string,
    private readonly key: string,
    options: { format?: DataFormat; schemaVersion?: number } = {},
  ) {
    this.format = options.format ?? CURRENT_FORMAT;
    this.schemaVersion = options.schemaVersion ?? SCHEMA_VERSION;
  }

  /** The layout this build expects, read from the witness row (the same row that tells a wrong key from an empty base). */
  async status(): Promise<StoreStatus> {
    try {
      const filter = encodeURIComponent(`key="${PROBE_KEY}"`);
      const r = await this.request<{ items: { data: { schemaVersion?: number } | null }[] }>(
        'GET',
        `/api/collections/${DOCS}/records?filter=${filter}&perPage=1&skipTotal=1`,
      );
      if (r.status === 404) return { state: 'invalid', problem: 'schema_missing' };
      if (r.status !== 200) return { state: 'unreachable' };
      const row = r.body.items[0];
      if (!row) return { state: 'invalid', problem: 'bad_key' };
      const found = row.data?.schemaVersion ?? 0;
      if (found > this.schemaVersion) return { state: 'too_recent', found, supported: this.schemaVersion };
      if (found < this.schemaVersion) return { state: 'needs_upgrade', found, expected: this.schemaVersion };
      return { state: 'ready' };
    } catch (e) {
      if (e instanceof NetworkError) return { state: 'unreachable' };
      return { state: 'unreachable' };
    }
  }

  readIssues(): readonly ReadIssue[] {
    return [...this.issues.values()];
  }

  /** Whether the database answers (a cheap request, no key needed). */
  async ping(): Promise<boolean> {
    try {
      return (await call(this.base, 'GET', '/api/health')).status === 200;
    } catch {
      return false;
    }
  }

  subscribe(onChange: (e: ChangeEvent) => void) {
    return connectRealtime(this.base, this.key, onChange);
  }

  private request<T>(method: string, path: string, body?: unknown) {
    return call<T>(this.base, method, path, { body, headers: keyHeaders(this.key) });
  }

  private async fetchDoc(key: string): Promise<DocRecord | null> {
    // Ids come from the page address and from files: only ever put a plain identifier inside a PocketBase filter.
    if (!SAFE_KEY.test(key)) return null;
    const filter = encodeURIComponent(`key="${key}"`);
    const r = await this.request<{ items: DocRecord[] }>(
      'GET',
      `/api/collections/${DOCS}/records?filter=${filter}&perPage=1&skipTotal=1`,
    );
    if (r.status !== 200) throw new PocketBaseError(r.status, detailOf(r.body));
    const rec = r.body.items[0] ?? null;
    if (rec) this.recordIds.set(key, rec.id);
    return rec;
  }

  private async listDocs(kind: DocKind, deleted: boolean): Promise<DocRecord[]> {
    const filter = encodeURIComponent(`kind="${kind}" && deleted=${deleted}`);
    const out: DocRecord[] = [];
    for (let page = 1; ; page += 1) {
      const r = await this.request<{ items: DocRecord[] }>(
        'GET',
        `/api/collections/${DOCS}/records?filter=${filter}&perPage=${PAGE}&page=${page}&skipTotal=1&sort=created`,
      );
      if (r.status !== 200) throw new PocketBaseError(r.status, detailOf(r.body));
      for (const rec of r.body.items) {
        this.recordIds.set(rec.key, rec.id);
        out.push(rec);
      }
      if (r.body.items.length < PAGE) return out;
    }
  }

  /** A row in the current format, or null (with a recorded issue) when this build cannot read it. */
  private toStored(rec: DocRecord): StoredSimulation | null {
    const r = readSimulation(rec.data, rec.dataVersion, this.format);
    if (!r.ok) {
      this.issues.set(rec.key, { id: rec.key, reason: r.reason, trashed: rec.deleted });
      return null;
    }
    this.issues.delete(rec.key);
    return {
      id: rec.key,
      rev: rec.rev,
      dataVersion: this.format.version,
      updatedAt: rec.stamp,
      deletedAt: rec.deleted ? rec.deletedAt || rec.stamp : null,
      data: r.data,
    };
  }

  /** The decoded current row of a document about to be rewritten: refuses (throws) what this build cannot read. */
  private mustRead(rec: DocRecord): StoredSimulation {
    const s = this.toStored(rec);
    if (!s) throw new UnreadableDataError(rec.key, this.issues.get(rec.key)?.reason ?? 'invalid');
    return s;
  }

  private async listStored(trashed: boolean) {
    for (const [id, issue] of this.issues)
      if (issue.trashed === trashed && id !== DEFAULTS_KEY) this.issues.delete(id);
    const out: StoredSimulation[] = [];
    for (const rec of await this.listDocs('simulation', trashed)) {
      const s = this.toStored(rec);
      if (s) out.push(s);
    }
    return out;
  }

  list() {
    return this.listStored(false);
  }

  listDeleted() {
    return this.listStored(true);
  }

  async get(id: string) {
    const rec = await this.fetchDoc(id);
    return rec && rec.kind === 'simulation' ? this.toStored(rec) : null;
  }

  /**
   * One compare-and-swap. `baseRev` 0 creates the document. The batch either applies both writes or none: a lost race
   * (the journal row `(key, rev)` already exists, or the update rule sees another `rev`) fails it whole.
   */
  private async cas(
    key: string,
    kind: DocKind,
    baseRev: number,
    fields: Record<string, unknown>,
    journal: unknown,
  ): Promise<{ ok: true; rev: number } | { ok: false; current: DocRecord | null }> {
    const cur = await this.fetchDoc(key);
    if ((cur?.rev ?? 0) !== baseRev) return { ok: false, current: cur };
    // Never overwrite what this build cannot read (written by a newer version, or invalid): that would destroy it.
    if (cur && (kind === 'defaults' ? !this.toDefaults(cur) : !this.toStored(cur))) {
      throw new UnreadableDataError(key, this.issues.get(key)?.reason ?? 'invalid');
    }
    const rev = baseRev + 1;
    const row = { ...fields, kind, key, rev, prevRev: baseRev, dataVersion: this.format.version };
    const doc =
      baseRev === 0
        ? { method: 'POST', url: `/api/collections/${DOCS}/records`, body: row }
        : { method: 'PATCH', url: `/api/collections/${DOCS}/records/${cur!.id}`, body: row };
    const r = await this.request('POST', '/api/batch', {
      requests: [
        {
          method: 'POST',
          url: `/api/collections/${REVISIONS}/records`,
          body: { docId: key, rev, data: journal },
        },
        doc,
      ],
    });
    if (r.status === 200) return { ok: true, rev };
    // Lost the race, or a real failure: read again before concluding (a refused write also answers 400/404).
    const after = await this.fetchDoc(key);
    if ((after?.rev ?? 0) !== baseRev) return { ok: false, current: after };
    throw new PocketBaseError(r.status, detailOf(r.body) || JSON.stringify(r.body).slice(0, 300));
  }

  private async putSimulation(
    id: string,
    baseRev: number,
    data: SimulationInput,
    now: string,
    extra: { deleted: boolean; deletedAt: string },
  ): Promise<PutResult> {
    const r = await this.cas(id, 'simulation', baseRev, { data, stamp: now, ...extra }, data);
    return r.ok ? r : { ok: false, conflict: true, current: r.current ? this.toStoredSafe(r.current) : null };
  }

  /** The current version handed back on a conflict; a row of a newer schema cannot be shown, so none is given. */
  private toStoredSafe(rec: DocRecord): StoredSimulation | null {
    return rec.kind === 'simulation' ? this.toStored(rec) : null;
  }

  async putIfRev(id: string, baseRev: number, data: SimulationInput, now: string) {
    // Strict parse: anything that is not an input (e.g. a computed field) throws and is never written.
    const clean = SimulationInputSchema.parse(data);
    return this.putSimulation(id, baseRev, clean, now, { deleted: false, deletedAt: '' });
  }

  async softDelete(id: string, baseRev: number, now: string): Promise<PutResult> {
    const cur = await this.fetchDoc(id);
    if (!cur || cur.kind !== 'simulation' || cur.rev !== baseRev) {
      return { ok: false, conflict: true, current: cur ? this.toStoredSafe(cur) : null };
    }
    return this.putSimulation(id, baseRev, this.mustRead(cur).data, now, {
      deleted: true,
      deletedAt: now,
    });
  }

  /**
   * Deletes the document, then its history. The delete rule (migration 002) only lets a trashed document go, and only
   * when the request names its revision (`?rev=`): that is the compare-and-swap. The history is removed afterwards, only
   * the entries seen before (a simulation re-created under the same id is not touched).
   */
  async purge(id: string, baseRev: number): Promise<PurgeResult> {
    const cur = await this.fetchDoc(id);
    if (!cur) return { ok: true };
    if (cur.kind !== 'simulation' || cur.rev !== baseRev || !cur.deleted) {
      return { ok: false, conflict: true, current: this.toStoredSafe(cur) };
    }
    const history: string[] = [];
    const filter = encodeURIComponent(`docId="${id}"`);
    for (let page = 1; ; page += 1) {
      const r = await this.request<{ items: { id: string }[] }>(
        'GET',
        `/api/collections/${REVISIONS}/records?filter=${filter}&perPage=${PAGE}&page=${page}&skipTotal=1&fields=id`,
      );
      if (r.status !== 200) throw new PocketBaseError(r.status, detailOf(r.body));
      history.push(...r.body.items.map((i) => i.id));
      if (r.body.items.length < PAGE) break;
    }
    // Same arbiter as every write: a journal row for the next revision, in the same batch as the delete. A restore or an
    // edit racing this one needs that very row, so exactly one of the two batches goes through. (The delete rule alone
    // is not enough: PocketBase checks it and deletes in two steps.)
    const del = await this.request<{ status: number; body: { id?: string } }[]>('POST', '/api/batch', {
      requests: [
        {
          method: 'POST',
          url: `/api/collections/${REVISIONS}/records`,
          body: { docId: id, rev: baseRev + 1, data: null },
        },
        { method: 'DELETE', url: `/api/collections/${DOCS}/records/${cur.id}?rev=${baseRev}` },
      ],
    });
    this.recordIds.delete(id);
    if (del.status !== 200) {
      const after = await this.fetchDoc(id);
      if (!after) return { ok: true };
      if (after.rev !== baseRev || !after.deleted) {
        return { ok: false, conflict: true, current: this.toStoredSafe(after) };
      }
      throw new PocketBaseError(del.status, detailOf(del.body));
    }
    const marker = Array.isArray(del.body) ? del.body[0]?.body.id : undefined;
    if (marker) history.push(marker); // it served its purpose: nothing may stay behind that could block a later simulation of the same id
    this.issues.delete(id);
    for (let i = 0; i < history.length; i += BATCH_DELETES) {
      const requests = history
        .slice(i, i + BATCH_DELETES)
        .map((rid) => ({ method: 'DELETE', url: `/api/collections/${REVISIONS}/records/${rid}` }));
      const r = await this.request('POST', '/api/batch', { requests });
      if (r.status !== 200) throw new PocketBaseError(r.status, detailOf(r.body));
    }
    return { ok: true };
  }

  async restore(id: string, baseRev: number, now: string): Promise<PutResult> {
    const cur = await this.fetchDoc(id);
    if (!cur || cur.kind !== 'simulation' || cur.rev !== baseRev) {
      return { ok: false, conflict: true, current: cur ? this.toStoredSafe(cur) : null };
    }
    return this.putSimulation(id, baseRev, this.mustRead(cur).data, now, {
      deleted: false,
      deletedAt: '',
    });
  }

  private toDefaults(rec: DocRecord): StoredDefaults | null {
    if (rec.kind !== 'defaults') return null;
    const r = readDefaults(rec.data, rec.dataVersion, this.format);
    if (!r.ok) {
      this.issues.set(DEFAULTS_KEY, { id: DEFAULTS_KEY, reason: r.reason, trashed: false });
      return null;
    }
    this.issues.delete(DEFAULTS_KEY);
    return { rev: rec.rev, updatedAt: rec.stamp, data: r.data };
  }

  async getDefaults(): Promise<StoredDefaults | null> {
    const rec = await this.fetchDoc(DEFAULTS_KEY);
    return rec ? this.toDefaults(rec) : null;
  }

  async putDefaultsIfRev(baseRev: number, data: SharedDefaults, now: string): Promise<PutDefaultsResult> {
    const clean = SharedDefaultsSchema.parse(data); // strict: only common inputs are ever written
    const r = await this.cas(
      DEFAULTS_KEY,
      'defaults',
      baseRev,
      { data: clean, stamp: now, deleted: false, deletedAt: '' },
      clean,
    );
    if (r.ok) return r;
    return { ok: false, conflict: true, current: r.current ? this.toDefaults(r.current) : null };
  }

  /** Rewrites documents stored in an older data format (compare-and-swap, so a concurrent edit simply wins). */
  async upgradeData(): Promise<UpgradeReport> {
    const report: UpgradeReport = { upgraded: 0, failed: 0 };
    const stale: DocRecord[] = [];
    for (const trashed of [false, true]) {
      for (const rec of await this.listDocs('simulation', trashed)) stale.push(rec);
    }
    const defaults = await this.fetchDoc(DEFAULTS_KEY);
    if (defaults && defaults.kind === 'defaults') stale.push(defaults);
    for (const rec of stale) {
      if (rec.dataVersion >= this.format.version) continue;
      const r =
        rec.kind === 'defaults'
          ? readDefaults(rec.data, rec.dataVersion, this.format)
          : readSimulation(rec.data, rec.dataVersion, this.format);
      if (!r.ok) {
        report.failed += 1;
        continue;
      }
      const done = await this.cas(
        rec.key,
        rec.kind,
        rec.rev,
        { data: r.data, stamp: rec.stamp, deleted: rec.deleted, deletedAt: rec.deletedAt },
        r.data,
      );
      if (done.ok) report.upgraded += 1; // else another writer got there first: nothing left to do
    }
    return report;
  }
}
