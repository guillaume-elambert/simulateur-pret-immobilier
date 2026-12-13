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
import { execute, isMissingTable, LibsqlError, ping, refusalOf, transaction, type Conn } from './client';
import { readJournal } from './migrate';
import { PAGE, pollChanges } from './realtime';
import { DEFAULTS_KEY, DOCS, MIGRATION_LIST, REVISIONS, type DocKind, type Migration } from './schema';

/** A `sp_docs` row, with `data` parsed. */
interface DocRecord {
  key: string;
  kind: DocKind;
  rev: number;
  dataVersion: number;
  data: unknown;
  deleted: boolean;
  deletedAt: string;
  stamp: string;
}

const COLUMNS = 'key, kind, rev, data_version, data, deleted, deleted_at, stamp';

function toRecord(row: Record<string, string | number | null>): DocRecord {
  let data: unknown;
  try {
    data = JSON.parse(String(row.data));
  } catch {
    data = undefined; // damaged text: read as an invalid document, never thrown at the whole list
  }
  return {
    key: String(row.key),
    kind: row.kind as DocKind,
    rev: Number(row.rev),
    dataVersion: Number(row.data_version),
    data,
    deleted: Number(row.deleted) === 1,
    deletedAt: String(row.deleted_at ?? ''),
    stamp: String(row.stamp ?? ''),
  };
}

/**
 * StorageAdapter on a libSQL database (`sqld` or Turso) prepared by `prepareDatabase` (ADR-010). Every write is a
 * compare-and-swap on `rev` done as ONE transaction in ONE request (ADR-015): `UPDATE … WHERE key = ? AND rev = ?`
 * (or `INSERT … ON CONFLICT DO NOTHING` for a creation), then the journal row, written only if that statement changed a
 * row (`changes() = 1`), then `COMMIT`. A lost race changes nothing and is reported as a conflict; `UNIQUE(doc_id, rev)`
 * in the journal is a second, independent arbiter. Inputs only: data goes through the same strict schemas as the other
 * adapters.
 */
export class LibsqlAdapter implements RemoteStorageAdapter {
  readonly capabilities = { autoMigrate: true, realtime: true, atomicCas: true };
  private readonly conn: Conn;
  private readonly format: DataFormat;
  private readonly migrations: readonly Migration[];
  private readonly pollMs: number | undefined;
  private issues = new Map<string, ReadIssue>();

  constructor(
    base: string,
    token: string,
    options: { format?: DataFormat; migrations?: readonly Migration[]; pollMs?: number } = {},
  ) {
    this.conn = { base, token };
    this.format = options.format ?? CURRENT_FORMAT;
    this.migrations = options.migrations ?? MIGRATION_LIST;
    this.pollMs = options.pollMs;
  }

  /** The layout this build expects, read from the migrations journal. */
  async status(): Promise<StoreStatus> {
    try {
      const journal = await readJournal(this.conn);
      if (journal === null) return { state: 'invalid', problem: 'schema_missing' };
      const known = new Set(this.migrations.map((m) => m.id));
      const expected = this.migrations.length;
      if ([...journal.keys()].some((id) => !known.has(id)) || journal.size > expected) {
        return { state: 'too_recent', found: journal.size, supported: expected };
      }
      if (journal.size < expected) return { state: 'needs_upgrade', found: journal.size, expected };
      return { state: 'ready' };
    } catch (e) {
      if (refusalOf(e) === 'bad_key') return { state: 'invalid', problem: 'bad_key' };
      if (isMissingTable(e)) return { state: 'invalid', problem: 'schema_missing' };
      return { state: 'unreachable' };
    }
  }

  readIssues(): readonly ReadIssue[] {
    return [...this.issues.values()];
  }

  /** Whether the database answers (a cheap request, no token needed). */
  ping(): Promise<boolean> {
    return ping(this.conn);
  }

  /** Changes made by other devices, by polling the journal (ADR-010). Own writes are announced too. */
  subscribe(onChange: (e: ChangeEvent) => void) {
    return pollChanges(
      {
        head: async () => {
          const r = await execute(this.conn, {
            sql: `SELECT COALESCE(MAX(seq), 0) AS head FROM ${REVISIONS}`,
          });
          return Number(r.rows[0]?.head ?? 0);
        },
        since: async (cursor) => {
          const r = await execute(this.conn, {
            sql: `SELECT seq, doc_id, rev FROM ${REVISIONS} WHERE seq > ? ORDER BY seq LIMIT ${PAGE}`,
            args: [cursor],
          });
          return r.rows.map((x) => ({ seq: Number(x.seq), id: String(x.doc_id), rev: Number(x.rev) }));
        },
      },
      onChange,
      this.pollMs,
    );
  }

  private async fetchDoc(key: string): Promise<DocRecord | null> {
    const r = await execute(this.conn, { sql: `SELECT ${COLUMNS} FROM ${DOCS} WHERE key = ?`, args: [key] });
    return r.rows[0] ? toRecord(r.rows[0]) : null;
  }

  private async listDocs(kind: DocKind, deleted: boolean): Promise<DocRecord[]> {
    const r = await execute(this.conn, {
      sql: `SELECT ${COLUMNS} FROM ${DOCS} WHERE kind = ? AND deleted = ? ORDER BY seq`,
      args: [kind, deleted ? 1 : 0],
    });
    return r.rows.map(toRecord);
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
   * One compare-and-swap. `baseRev` 0 creates the document. The transaction either applies both writes or none: a
   * lost race (the row is no longer at `baseRev`) changes nothing and writes no journal row.
   */
  private async cas(
    key: string,
    kind: DocKind,
    baseRev: number,
    fields: { data: unknown; stamp: string; deleted: boolean; deletedAt: string },
    journal: unknown,
  ): Promise<{ ok: true; rev: number } | { ok: false; current: DocRecord | null }> {
    const cur = await this.fetchDoc(key);
    if ((cur?.rev ?? 0) !== baseRev) return { ok: false, current: cur };
    // Never overwrite what this build cannot read (written by a newer version, or invalid): that would destroy it.
    if (cur && (kind === 'defaults' ? !this.toDefaults(cur) : !this.toStored(cur))) {
      throw new UnreadableDataError(key, this.issues.get(key)?.reason ?? 'invalid');
    }
    const rev = baseRev + 1;
    const data = JSON.stringify(fields.data);
    const columns = [
      kind,
      rev,
      this.format.version,
      data,
      fields.deleted ? 1 : 0,
      fields.deletedAt,
      fields.stamp,
    ];
    const write =
      baseRev === 0
        ? {
            sql: `INSERT INTO ${DOCS} (key, kind, rev, data_version, data, deleted, deleted_at, stamp)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO NOTHING`,
            args: [key, ...columns],
          }
        : {
            sql: `UPDATE ${DOCS} SET kind = ?, rev = ?, data_version = ?, data = ?, deleted = ?, deleted_at = ?,
                  stamp = ? WHERE key = ? AND rev = ?`,
            args: [...columns, key, baseRev],
          };
    const out = await transaction(this.conn, [
      write,
      {
        sql: `INSERT INTO ${REVISIONS} (doc_id, rev, data) SELECT ?, ?, ? WHERE changes() = 1`,
        args: [key, rev, JSON.stringify(journal)],
      },
    ]);
    if (out.committed && out.results[0]?.changes === 1 && out.results[1]?.changes === 1)
      return { ok: true, rev };
    // Lost the race, or a real failure: read again before concluding.
    const after = await this.fetchDoc(key);
    if ((after?.rev ?? 0) !== baseRev) return { ok: false, current: after };
    throw new LibsqlError(200, out.error?.message ?? 'write refused', out.error?.code);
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
    return this.putSimulation(id, baseRev, this.mustRead(cur).data, now, { deleted: true, deletedAt: now });
  }

  async restore(id: string, baseRev: number, now: string): Promise<PutResult> {
    const cur = await this.fetchDoc(id);
    if (!cur || cur.kind !== 'simulation' || cur.rev !== baseRev) {
      return { ok: false, conflict: true, current: cur ? this.toStoredSafe(cur) : null };
    }
    return this.putSimulation(id, baseRev, this.mustRead(cur).data, now, { deleted: false, deletedAt: '' });
  }

  /**
   * Deletes the document and its history in ONE transaction (the delete decides: nothing else happens if the document
   * is no longer the trashed one at `baseRev`). A tombstone journal row (revision 0, no content) is what makes the
   * change reach the other devices' feed, since the rows that carried it are gone; revision numbers start at 1, so a
   * later simulation with the same id is not in its way.
   */
  async purge(id: string, baseRev: number): Promise<PurgeResult> {
    const cur = await this.fetchDoc(id);
    if (!cur) return { ok: true };
    if (cur.kind !== 'simulation' || cur.rev !== baseRev || !cur.deleted) {
      return { ok: false, conflict: true, current: this.toStoredSafe(cur) };
    }
    const out = await transaction(this.conn, [
      {
        sql: `DELETE FROM ${DOCS} WHERE key = ? AND rev = ? AND deleted = 1 AND kind = 'simulation'`,
        args: [id, baseRev],
      },
      {
        sql: `INSERT OR REPLACE INTO ${REVISIONS} (doc_id, rev, data) SELECT ?, 0, 'null' WHERE changes() = 1`,
        args: [id],
      },
      {
        sql: `DELETE FROM ${REVISIONS} WHERE doc_id = ? AND rev <> 0 AND NOT EXISTS (SELECT 1 FROM ${DOCS} WHERE key = ?)`,
        args: [id, id],
      },
    ]);
    if (out.committed && out.results[0]?.changes === 1) {
      this.issues.delete(id);
      return { ok: true };
    }
    const after = await this.fetchDoc(id);
    if (!after) return { ok: true };
    if (after.rev !== baseRev || !after.deleted) {
      return { ok: false, conflict: true, current: this.toStoredSafe(after) };
    }
    throw new LibsqlError(200, out.error?.message ?? 'delete refused', out.error?.code);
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
