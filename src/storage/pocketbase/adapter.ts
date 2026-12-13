import {
  DATA_VERSION,
  SimulationInputSchema,
  type SimulationInput,
  type StoredSimulation,
} from '../../domain/simulation';
import { SharedDefaultsSchema, type SharedDefaults, type StoredDefaults } from '../../domain/defaults';
import type { ChangeEvent, PutDefaultsResult, PutResult, StorageAdapter } from '../adapter';
import { call, detailOf, keyHeaders, PocketBaseError } from './client';
import { connectRealtime } from './realtime';
import { DEFAULTS_KEY, DOCS, REVISIONS, type DocKind } from './schema';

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

/**
 * StorageAdapter on a PocketBase instance prepared by `provision` (ADR-010). Every write is a compare-and-swap on
 * `rev` done in ONE transaction (`/api/batch`: journal row + document update), arbitrated by `UNIQUE(docId, rev)` and
 * by the update rule. Inputs only: data goes through the same strict schemas as the local adapter.
 */
export class PocketBaseAdapter implements StorageAdapter {
  readonly capabilities = { autoMigrate: true, realtime: true, atomicCas: true };
  /** PocketBase record id of each document key (they differ: our keys are UUIDs, PocketBase ids are 15 characters). */
  private recordIds = new Map<string, string>();

  constructor(
    private readonly base: string,
    private readonly key: string,
  ) {}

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

  /** Rows written by a newer client (higher `dataVersion`) are left alone: this client cannot read them safely. */
  private static readable = (rec: DocRecord) => rec.dataVersion <= DATA_VERSION;

  private toStored(rec: DocRecord): StoredSimulation {
    return {
      id: rec.key,
      rev: rec.rev,
      dataVersion: rec.dataVersion,
      updatedAt: rec.stamp,
      deletedAt: rec.deleted ? rec.deletedAt || rec.stamp : null,
      data: SimulationInputSchema.parse(rec.data),
    };
  }

  async list() {
    return (await this.listDocs('simulation', false))
      .filter(PocketBaseAdapter.readable)
      .map((r) => this.toStored(r));
  }

  async listDeleted() {
    return (await this.listDocs('simulation', true))
      .filter(PocketBaseAdapter.readable)
      .map((r) => this.toStored(r));
  }

  async get(id: string) {
    const rec = await this.fetchDoc(id);
    return rec && rec.kind === 'simulation' && PocketBaseAdapter.readable(rec) ? this.toStored(rec) : null;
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
    const rev = baseRev + 1;
    const row = { ...fields, kind, key, rev, prevRev: baseRev, dataVersion: DATA_VERSION };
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
    return rec.kind === 'simulation' && PocketBaseAdapter.readable(rec) ? this.toStored(rec) : null;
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
    return this.putSimulation(id, baseRev, SimulationInputSchema.parse(cur.data), now, {
      deleted: true,
      deletedAt: now,
    });
  }

  async restore(id: string, baseRev: number, now: string): Promise<PutResult> {
    const cur = await this.fetchDoc(id);
    if (!cur || cur.kind !== 'simulation' || cur.rev !== baseRev) {
      return { ok: false, conflict: true, current: cur ? this.toStoredSafe(cur) : null };
    }
    return this.putSimulation(id, baseRev, SimulationInputSchema.parse(cur.data), now, {
      deleted: false,
      deletedAt: '',
    });
  }

  async getDefaults(): Promise<StoredDefaults | null> {
    const rec = await this.fetchDoc(DEFAULTS_KEY);
    if (!rec || rec.kind !== 'defaults' || !PocketBaseAdapter.readable(rec)) return null;
    return { rev: rec.rev, updatedAt: rec.stamp, data: SharedDefaultsSchema.parse(rec.data) };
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
    const cur = r.current;
    return {
      ok: false,
      conflict: true,
      current:
        cur && cur.kind === 'defaults' && PocketBaseAdapter.readable(cur)
          ? { rev: cur.rev, updatedAt: cur.stamp, data: SharedDefaultsSchema.parse(cur.data) }
          : null,
    };
  }
}
