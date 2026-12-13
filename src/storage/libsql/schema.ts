/**
 * Database layout on libSQL (ADR-010, ADR-015, ADR-016, ADR-031). Names are prefixed so that the app can share a
 * database with anything else. Only INPUTS are stored: no column holds a result.
 *
 * - `sp_docs`: one row per simulation (`kind` = `simulation`) and one for the common values (`defaults`). `data` is the
 *   JSON of the inputs, `data_version` the format it was written in (ADR-031).
 * - `sp_revisions`: append-only journal, `UNIQUE(doc_id, rev)`: the arbiter of concurrent writers, and the cursor
 *   (`seq`) that devices poll to hear about changes.
 * - `sp_migrations`: applied migrations with their checksum (created by the app before the first migration).
 *
 * Writes are ONE transaction in ONE request (see `adapter.ts`): an `UPDATE … WHERE rev = ?` whose outcome decides
 * whether the journal row is written at all.
 */
export const DOCS = 'sp_docs';
export const REVISIONS = 'sp_revisions';
export const MIGRATIONS = 'sp_migrations';
export const DEFAULTS_KEY = 'defaults';
export type DocKind = 'simulation' | 'defaults';

/**
 * A migration is additive (SPEC §7.3, expand/contract): it creates tables, columns and indexes, and never removes or
 * retypes anything, so a device still on the previous build keeps working while the others upgrade. It runs as one
 * transaction together with its journal row: either the whole migration is recorded, or nothing changed. Never edit a
 * shipped migration (its checksum is in every database's journal): add the next.
 */
export interface Migration {
  id: string;
  /** What the migration changes, for the journal. */
  description: string;
  /** SQL, in order. No `IF NOT EXISTS`: the journal is what makes a migration run once. */
  statements: readonly string[];
}

export const MIGRATION_LIST: readonly Migration[] = [
  {
    id: '001_init',
    description: 'docs + revisions (UNIQUE doc_id,rev; seq = change cursor)',
    statements: [
      `CREATE TABLE ${DOCS} (
         seq INTEGER PRIMARY KEY AUTOINCREMENT,
         key TEXT NOT NULL UNIQUE,
         kind TEXT NOT NULL,
         rev INTEGER NOT NULL,
         data_version INTEGER NOT NULL,
         data TEXT NOT NULL,
         deleted INTEGER NOT NULL DEFAULT 0,
         deleted_at TEXT NOT NULL DEFAULT '',
         stamp TEXT NOT NULL DEFAULT ''
       )`,
      `CREATE INDEX idx_${DOCS}_kind_deleted ON ${DOCS} (kind, deleted)`,
      `CREATE TABLE ${REVISIONS} (
         seq INTEGER PRIMARY KEY AUTOINCREMENT,
         doc_id TEXT NOT NULL,
         rev INTEGER NOT NULL,
         data TEXT NOT NULL,
         UNIQUE (doc_id, rev)
       )`,
    ],
  },
];

/** Highest layout this client understands (= number of migrations it knows). */
export const SCHEMA_VERSION = MIGRATION_LIST.length;

/** Created before any migration so that the journal can record the first one. Never changes. */
export const JOURNAL_SQL = `CREATE TABLE IF NOT EXISTS ${MIGRATIONS} (
  migration_id TEXT PRIMARY KEY NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT ''
)`;
