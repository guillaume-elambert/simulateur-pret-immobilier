import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { MigrationFailedError, SchemaTooRecentError } from './errors';

/**
 * Versioned IndexedDB (SPEC §7.3). A database has an ordered list of migrations (`version` 1, 2, 3, …); opening it runs,
 * inside IndexedDB's own upgrade transaction (atomic: all or nothing), every migration newer than what the browser
 * holds. Migrations are additive: they create stores and indexes and may rewrite records, they never drop a store
 * that holds user data. Opening a database a NEWER build created fails with `SchemaTooRecentError`: an old build never
 * writes into a layout it does not know.
 */
export type UpgradeTransaction = IDBPTransaction<unknown, string[], 'versionchange'>;

export interface IdbMigration {
  version: number;
  /** What the migration changes (for people reading the list). */
  description: string;
  up(db: IDBPDatabase, tx: UpgradeTransaction): void | Promise<void>;
}

export interface OpenHooks {
  /** Another tab holds an older connection open and prevents this upgrade until it closes. */
  onBlocked?: () => void;
  /** This connection is the old one: a newer build wants to upgrade, so it was closed to let it through. */
  onSuperseded?: () => void;
}

export const latestVersion = (migrations: readonly IdbMigration[]) =>
  migrations[migrations.length - 1]?.version ?? 0;

/** Throws if the list is not 1, 2, 3, … without gaps or repeats: a hole would silently skip a migration. */
export function assertConsecutive(migrations: readonly IdbMigration[]) {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`migration ${m.version} is out of order (expected ${i + 1})`);
  });
}

export async function openVersioned(
  name: string,
  migrations: readonly IdbMigration[],
  hooks: OpenHooks = {},
): Promise<IDBPDatabase> {
  assertConsecutive(migrations);
  const target = latestVersion(migrations);
  let failure: MigrationFailedError | null = null;
  try {
    return await openDB(name, target, {
      upgrade(db, oldVersion, _newVersion, tx) {
        // `idb` does not wait for what this returns and an error here would leave the database half upgraded: run the
        // steps ourselves and, on the first failure, abort the upgrade transaction (IndexedDB then rolls back all of it).
        tx.done.catch(() => undefined); // an aborted upgrade is reported through the open call below
        void (async () => {
          for (const m of migrations) {
            if (m.version <= oldVersion) continue;
            try {
              await m.up(db, tx as UpgradeTransaction);
            } catch (cause) {
              failure = new MigrationFailedError(m.version, cause);
              tx.abort();
              return;
            }
          }
        })();
      },
      blocked: () => hooks.onBlocked?.(),
      blocking(_current, _blocked, event) {
        // A newer build is upgrading: let go of the database, then tell the page (it must reload to follow).
        (event.target as IDBDatabase | null)?.close();
        hooks.onSuperseded?.();
      },
      terminated: () => hooks.onSuperseded?.(),
    });
  } catch (e) {
    if (failure) throw failure;
    if (e instanceof DOMException && e.name === 'VersionError') throw new SchemaTooRecentError(null, target);
    throw e;
  }
}
