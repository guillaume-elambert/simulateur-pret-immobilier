import type { ReadFailure } from '../domain/format';

/** The request never reached the database: network down, CORS refused, mixed content, host unreachable. */
export class NetworkError extends Error {}

/** A write that would touch a document this app version cannot read safely (written by a newer version, or invalid). */
export class UnreadableDataError extends Error {
  constructor(
    readonly id: string,
    readonly reason: ReadFailure,
  ) {
    super(`document ${id} is unreadable (${reason})`);
  }
}

/** The local database was created by a newer version of the app: this build must not open or change it. */
export class SchemaTooRecentError extends Error {
  constructor(
    readonly found: number | null,
    readonly supported: number,
  ) {
    super(`database version ${found ?? '?'} is newer than the ${supported} this build supports`);
  }
}

/** A layout migration of the local database failed: the whole upgrade was rolled back and the database is as it was. */
export class MigrationFailedError extends Error {
  constructor(
    readonly version: number,
    readonly cause: unknown,
  ) {
    super(
      `migration to version ${version} failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}
