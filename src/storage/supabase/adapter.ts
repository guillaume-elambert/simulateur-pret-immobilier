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
import { UnreadableDataError } from '../errors';
import { errorOf, ping, refusalOf, request, SupabaseError, type Conn, type Reply } from './client';
import { readJournal } from './migrate';
import { connectRealtime } from './realtime';
import {
  DEFAULTS_KEY,
  DOCS,
  MIGRATION_LIST,
  REVISIONS,
  topicOf,
  type DocKind,
  type Migration,
} from './schema';

/** A `sp_docs` row as PostgREST returns it. */
interface DocRecord {
  key: string;
  kind: DocKind;
  rev: number;
  data_version: number;
  data: unknown;
  deleted: boolean;
  deleted_at: string;
  stamp: string;
}

const COLUMNS = 'key,kind,rev,data_version,data,deleted,deleted_at,stamp';
const PAGE = 500;
/** An announcement is repeated once after this delay: the trigger sends it before its transaction is visible. */
const SETTLE_MS = 800;
/** Backstop for an announcement that never arrives (Broadcast is not guaranteed): look at the journal this often. */
const CATCH_UP_MS = 15_000;
const enc = encodeURIComponent;

/**
 * StorageAdapter on a Supabase project prepared by its setup script and `prepareDatabase` (ADR-010). Every write is
 * ONE PostgREST request, hence one transaction: `PATCH …?key=eq.K&rev=eq.N` with `Prefer: return=representation` (an
 * empty answer = the document is no longer at `N` = conflict), or an insert that ignores duplicates for a creation. The
 * journal row and the change announcement are written by a trigger in that same transaction, and
 * `UNIQUE(doc_id, rev)` makes a second writer of the same revision fail the whole statement (409). Inputs only.
 */
export class SupabaseAdapter implements RemoteStorageAdapter {
  readonly capabilities = { autoMigrate: true, realtime: true, atomicCas: true };
  private readonly conn: Conn;
  private readonly format: DataFormat;
  private readonly migrations: readonly Migration[];
  private issues = new Map<string, ReadIssue>();
  private readonly catchUpMs: number;
  private readonly realtime: boolean;

  constructor(
    base: string,
    apikey: string,
    key: string,
    options: {
      format?: DataFormat;
      migrations?: readonly Migration[];
      catchUpMs?: number;
      realtime?: boolean;
    } = {},
  ) {
    this.catchUpMs = options.catchUpMs ?? CATCH_UP_MS;
    this.realtime = options.realtime ?? true;
    this.conn = { base, apikey, key };
    this.format = options.format ?? CURRENT_FORMAT;
    this.migrations = options.migrations ?? MIGRATION_LIST;
  }

  /** The layout this build expects, read from the migrations journal (readable with the access key only). */
  async status(): Promise<StoreStatus> {
    try {
      const journal = await readJournal(this.conn);
      const known = new Set(this.migrations.map((m) => m.id));
      const expected = this.migrations.length;
      if ([...journal.keys()].some((id) => !known.has(id)) || journal.size > expected) {
        return { state: 'too_recent', found: journal.size, supported: expected };
      }
      if (journal.size < expected) return { state: 'needs_upgrade', found: journal.size, expected };
      return { state: 'ready' };
    } catch (e) {
      const refused = refusalOf(e);
      if (refused === 'bad_key' || refused === 'bad_apikey') return { state: 'invalid', problem: 'bad_key' };
      if (refused === 'script_missing') return { state: 'invalid', problem: 'schema_missing' };
      return { state: 'unreachable' };
    }
  }

  readIssues(): readonly ReadIssue[] {
    return [...this.issues.values()];
  }

  ping(): Promise<boolean> {
    return ping(this.conn);
  }

  /**
   * Changes made by other devices, announced on a Broadcast channel (own writes are announced too). Two safety nets,
   * because Broadcast is a notification and not a log: each announcement is repeated once after a short delay (the
   * database sends it from inside the writing transaction, so a reader that reacts at once may not see the write yet;
   * listeners compare revisions, so a repeat is harmless), and while the tab is visible the journal is looked at now and
   * then, announcing `{ id: '*' }` when it moved without an announcement being heard.
   */
  subscribe(onChange: (e: ChangeEvent) => void) {
    let stopped = false;
    let stopRealtime: (() => void) | null = null;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const announce = (e: ChangeEvent) => {
      onChange(e);
      if (e.id === '*') return;
      const t = setTimeout(() => {
        timers.delete(t);
        if (!stopped) onChange(e);
      }, SETTLE_MS);
      timers.add(t);
    };
    if (this.realtime) {
      void topicOf(this.conn.key).then((topic) => {
        if (!stopped) stopRealtime = connectRealtime(this.conn.base, this.conn.apikey, topic, announce);
      });
    }
    let last: number | null = null;
    const look = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const seq = await this.lastRevisionSeq().catch(() => null);
      if (seq === null || stopped) return;
      if (last !== null && seq !== last) onChange({ id: '*', rev: 0 });
      last = seq;
    };
    void look();
    const poll = setInterval(() => void look(), this.catchUpMs);
    return () => {
      stopped = true;
      clearInterval(poll);
      for (const t of timers) clearTimeout(t);
      stopRealtime?.();
    };
  }

  /** Position of the last revision written: it moves with every write of every device. */
  private async lastRevisionSeq(): Promise<number | null> {
    const r = await request<{ seq: number }[]>(
      this.conn,
      'GET',
      `/rest/v1/${REVISIONS}?select=seq&order=seq.desc&limit=1`,
    );
    if (r.status !== 200 || !Array.isArray(r.body)) return null;
    return r.body[0]?.seq ?? 0;
  }

  private async rows(r: Reply): Promise<DocRecord[]> {
    if (r.status < 200 || r.status >= 300) throw errorOf(r);
    return Array.isArray(r.body) ? (r.body as DocRecord[]) : [];
  }

  private async fetchDoc(key: string): Promise<DocRecord | null> {
    const r = await request(this.conn, 'GET', `/rest/v1/${DOCS}?select=${COLUMNS}&key=eq.${enc(key)}`);
    return (await this.rows(r))[0] ?? null;
  }

  private async listDocs(kind: DocKind, deleted: boolean): Promise<DocRecord[]> {
    const out: DocRecord[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const r = await request(
        this.conn,
        'GET',
        `/rest/v1/${DOCS}?select=${COLUMNS}&kind=eq.${kind}&deleted=eq.${deleted}&order=seq&limit=${PAGE}&offset=${offset}`,
      );
      const page = await this.rows(r);
      out.push(...page);
      if (page.length < PAGE) return out;
    }
  }

  /** A row in the current format, or null (with a recorded issue) when this build cannot read it. */
  private toStored(rec: DocRecord): StoredSimulation | null {
    const r = readSimulation(rec.data, rec.data_version, this.format);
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
      deletedAt: rec.deleted ? rec.deleted_at || rec.stamp : null,
      data: r.data,
    };
  }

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

  /** One compare-and-swap. `baseRev` 0 creates the document. */
  private async cas(
    key: string,
    kind: DocKind,
    baseRev: number,
    fields: { data: unknown; stamp: string; deleted: boolean; deletedAt: string },
  ): Promise<{ ok: true; rev: number } | { ok: false; current: DocRecord | null }> {
    const cur = await this.fetchDoc(key);
    if ((cur?.rev ?? 0) !== baseRev) return { ok: false, current: cur };
    // Never overwrite what this build cannot read (written by a newer version, or invalid): that would destroy it.
    if (cur && (kind === 'defaults' ? !this.toDefaults(cur) : !this.toStored(cur))) {
      throw new UnreadableDataError(key, this.issues.get(key)?.reason ?? 'invalid');
    }
    const rev = baseRev + 1;
    const row = {
      kind,
      rev,
      data_version: this.format.version,
      data: fields.data,
      deleted: fields.deleted,
      deleted_at: fields.deletedAt,
      stamp: fields.stamp,
    };
    const r =
      baseRev === 0
        ? await request(this.conn, 'POST', `/rest/v1/${DOCS}?on_conflict=key`, {
            body: { key, ...row },
            prefer: 'resolution=ignore-duplicates,return=representation',
          })
        : await request(this.conn, 'PATCH', `/rest/v1/${DOCS}?key=eq.${enc(key)}&rev=eq.${baseRev}`, {
            body: row,
            prefer: 'return=representation',
          });
    if (r.status >= 200 && r.status < 300 && Array.isArray(r.body) && r.body.length === 1)
      return { ok: true, rev };
    // Nothing changed (lost the race), or the journal refused the revision (409), or a real failure: look again.
    const after = await this.fetchDoc(key);
    if ((after?.rev ?? 0) !== baseRev) return { ok: false, current: after };
    throw r.status >= 300 ? errorOf(r) : new SupabaseError(r.status, 'write changed nothing');
  }

  private async putSimulation(
    id: string,
    baseRev: number,
    data: SimulationInput,
    now: string,
    extra: { deleted: boolean; deletedAt: string },
  ): Promise<PutResult> {
    const r = await this.cas(id, 'simulation', baseRev, { data, stamp: now, ...extra });
    return r.ok ? r : { ok: false, conflict: true, current: r.current ? this.toStoredSafe(r.current) : null };
  }

  private toStoredSafe(rec: DocRecord): StoredSimulation | null {
    return rec.kind === 'simulation' ? this.toStored(rec) : null;
  }

  async putIfRev(id: string, baseRev: number, data: SimulationInput, now: string) {
    const clean = SimulationInputSchema.parse(data); // strict: anything that is not an input throws
    return this.putSimulation(id, baseRev, clean, now, { deleted: false, deletedAt: '' });
  }

  async softDelete(id: string, baseRev: number, now: string): Promise<PutResult> {
    const cur = await this.fetchDoc(id);
    if (!cur || cur.kind !== 'simulation' || cur.rev !== baseRev) {
      return { ok: false, conflict: true, current: cur ? this.toStoredSafe(cur) : null };
    }
    return this.putSimulation(id, baseRev, this.mustRead(cur).data, now, { deleted: true, deletedAt: now });
  }

  /**
   * One `DELETE` is one transaction: it names the revision and the trash state, and the row level security allows it
   * for a trashed row only (migration 002); a trigger removes the history and tells the other devices. An empty answer
   * means nothing matched: gone already, or no longer the trashed document that was asked for.
   */
  async purge(id: string, baseRev: number): Promise<PurgeResult> {
    const cur = await this.fetchDoc(id);
    if (!cur) return { ok: true };
    if (cur.kind !== 'simulation' || cur.rev !== baseRev || !cur.deleted) {
      return { ok: false, conflict: true, current: this.toStoredSafe(cur) };
    }
    const r = await request(
      this.conn,
      'DELETE',
      `/rest/v1/${DOCS}?key=eq.${enc(id)}&rev=eq.${baseRev}&deleted=eq.true&kind=eq.simulation`,
      { prefer: 'return=representation' },
    );
    if (r.status >= 200 && r.status < 300 && Array.isArray(r.body) && r.body.length === 1) {
      this.issues.delete(id);
      return { ok: true };
    }
    const after = await this.fetchDoc(id);
    if (!after) return { ok: true };
    if (after.rev !== baseRev || !after.deleted) {
      return { ok: false, conflict: true, current: this.toStoredSafe(after) };
    }
    throw r.status >= 300 ? errorOf(r) : new SupabaseError(r.status, 'delete changed nothing');
  }

  async restore(id: string, baseRev: number, now: string): Promise<PutResult> {
    const cur = await this.fetchDoc(id);
    if (!cur || cur.kind !== 'simulation' || cur.rev !== baseRev) {
      return { ok: false, conflict: true, current: cur ? this.toStoredSafe(cur) : null };
    }
    return this.putSimulation(id, baseRev, this.mustRead(cur).data, now, { deleted: false, deletedAt: '' });
  }

  private toDefaults(rec: DocRecord): StoredDefaults | null {
    if (rec.kind !== 'defaults') return null;
    const r = readDefaults(rec.data, rec.data_version, this.format);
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
    const clean = SharedDefaultsSchema.parse(data);
    const r = await this.cas(DEFAULTS_KEY, 'defaults', baseRev, {
      data: clean,
      stamp: now,
      deleted: false,
      deletedAt: '',
    });
    if (r.ok) return r;
    return { ok: false, conflict: true, current: r.current ? this.toDefaults(r.current) : null };
  }

  /** Rewrites documents stored in an older data format (compare-and-swap, so a concurrent edit simply wins). */
  async upgradeData(): Promise<UpgradeReport> {
    const report: UpgradeReport = { upgraded: 0, failed: 0 };
    const stale: DocRecord[] = [];
    for (const trashed of [false, true]) stale.push(...(await this.listDocs('simulation', trashed)));
    const defaults = await this.fetchDoc(DEFAULTS_KEY);
    if (defaults && defaults.kind === 'defaults') stale.push(defaults);
    for (const rec of stale) {
      if (rec.data_version >= this.format.version) continue;
      const r =
        rec.kind === 'defaults'
          ? readDefaults(rec.data, rec.data_version, this.format)
          : readSimulation(rec.data, rec.data_version, this.format);
      if (!r.ok) {
        report.failed += 1;
        continue;
      }
      const done = await this.cas(rec.key, rec.kind, rec.rev, {
        data: r.data,
        stamp: rec.stamp,
        deleted: rec.deleted,
        deletedAt: rec.deleted_at,
      });
      if (done.ok) report.upgraded += 1;
    }
    return report;
  }
}
