/**
 * Database layout (ADR-010, ADR-015, ADR-016). Names are prefixed so that the app can share a PocketBase instance
 * with anything else. Only INPUTS are stored: no column holds a result.
 *
 * - `sp_docs`: one row per simulation (`kind` = `simulation`), the common values (`defaults`) and a witness row
 *   (`probe`) that tells a wrong key (PocketBase answers a wrong key with an EMPTY LIST and status 200) from an empty base.
 * - `sp_revisions`: append-only journal, `UNIQUE(docId, rev)`: the arbiter of concurrent writers.
 * - `sp_migrations`: applied migrations (superuser only).
 *
 * Writes go through `POST /api/batch` (one transaction): [insert revision, update doc]. A single `PATCH` is NOT
 * atomic against its own rule (measured in M0b: 154 rounds out of 200 had two winners).
 */
export const DOCS = 'sp_docs';
export const REVISIONS = 'sp_revisions';
export const MIGRATIONS = 'sp_migrations';
export const PROBE_KEY = '__probe__';
export const DEFAULTS_KEY = 'defaults';
export type DocKind = 'simulation' | 'defaults' | 'probe';

export interface CollectionDef {
  name: string;
  type: 'base';
  fields: Record<string, unknown>[];
  indexes: string[];
  /** Access rules. Left out, a new collection is superuser-only and an existing one keeps the rule it has. */
  listRule?: string | null;
  viewRule?: string | null;
  createRule?: string | null;
  updateRule?: string | null;
  deleteRule?: string | null;
}

/** The rule every runtime access must satisfy. `key` is generated in the browser (base64url: no quote can appear). */
export const accessRule = (key: string): string => `@request.headers.x_key = "${key}"`;

/**
 * A migration is additive (SPEC §7.3, expand/contract): it names collections to create and, for ones that exist, the
 * fields and indexes to add; nothing is ever removed or retyped, so a device still on the previous build keeps working
 * while the others upgrade. Never edit a shipped migration (its checksum is in every database's journal): add the next.
 */
export interface Migration {
  id: string;
  /** What the migration changes, for the journal; the checksum covers this text, never the access key. */
  description: string;
  collections: (key: string) => CollectionDef[];
}

export const MIGRATION_LIST: readonly Migration[] = [
  {
    id: '001_init',
    description: 'docs + revisions (UNIQUE docId,rev) + migrations journal; access by x-key header',
    collections: (key) => {
      const rule = accessRule(key);
      return [
        {
          name: DOCS,
          type: 'base',
          fields: [
            { name: 'key', type: 'text', required: true },
            { name: 'kind', type: 'text', required: true },
            { name: 'rev', type: 'number' },
            { name: 'prevRev', type: 'number' },
            { name: 'dataVersion', type: 'number' },
            { name: 'data', type: 'json', maxSize: 2_000_000 },
            { name: 'deleted', type: 'bool' },
            { name: 'deletedAt', type: 'text' },
            { name: 'stamp', type: 'text' },
            // Collections made through the API do not get these by default; the list is ordered by creation.
            { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          ],
          indexes: [`CREATE UNIQUE INDEX idx_${DOCS}_key ON ${DOCS} (key)`],
          listRule: rule,
          viewRule: rule,
          createRule: rule,
          // The compare-and-swap: the writer must name the revision it read, and move forward.
          updateRule: `${rule} && @request.body.prevRev = rev && @request.body.rev > rev`,
          deleteRule: null,
        },
        {
          name: REVISIONS,
          type: 'base',
          fields: [
            { name: 'docId', type: 'text', required: true },
            { name: 'rev', type: 'number', required: true },
            { name: 'data', type: 'json', maxSize: 2_000_000 },
          ],
          indexes: [`CREATE UNIQUE INDEX idx_${REVISIONS}_doc_rev ON ${REVISIONS} (docId, rev)`],
          listRule: rule,
          viewRule: rule,
          createRule: rule,
          updateRule: null,
          deleteRule: null,
        },
        {
          name: MIGRATIONS,
          type: 'base',
          fields: [
            { name: 'migrationId', type: 'text', required: true },
            { name: 'checksum', type: 'text', required: true },
            { name: 'appliedAt', type: 'text' },
          ],
          indexes: [`CREATE UNIQUE INDEX idx_${MIGRATIONS}_id ON ${MIGRATIONS} (migrationId)`],
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
        },
      ];
    },
  },
  {
    id: '002_purge',
    description:
      'delete rules: a trashed document can be deleted when the request names its revision (?rev=); its history can be deleted',
    collections: (key) => {
      const rule = accessRule(key);
      return [
        // The compare-and-swap of the purge: only a trashed document, only at the revision the caller read.
        {
          name: DOCS,
          type: 'base',
          fields: [],
          indexes: [],
          deleteRule: `${rule} && deleted = true && @request.query.rev = rev`,
        },
        { name: REVISIONS, type: 'base', fields: [], indexes: [], deleteRule: rule },
      ];
    },
  },
];

/**
 * Highest schema version this client understands (= number of migrations it knows). A database announcing a higher one
 * is not touched; one announcing a lower one needs `upgradeSchema` (administrator, once).
 */
export const SCHEMA_VERSION = MIGRATION_LIST.length;
