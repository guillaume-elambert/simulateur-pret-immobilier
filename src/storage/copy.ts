import type { StorageAdapter } from './adapter';

export interface CopyReport {
  /** Simulations written to the destination (trash included). */
  copied: number;
  /** Already there (same id): left untouched, whatever their content. */
  skipped: number;
  defaults: boolean;
}

/**
 * Copies the simulations (trash included) and the common values from one store to another, without ever overwriting:
 * an id already in the destination is skipped (SPEC §7.1: no duplicates, UUID identifiers). Inputs only, through the
 * adapters' own strict schemas.
 */
export async function copyAll(from: StorageAdapter, to: StorageAdapter, now: string): Promise<CopyReport> {
  const report: CopyReport = { copied: 0, skipped: 0, defaults: false };
  const live = await from.list();
  const trashed = await from.listDeleted();
  for (const [sims, deleted] of [
    [live, false],
    [trashed, true],
  ] as const) {
    for (const s of sims) {
      if (await to.get(s.id)) {
        report.skipped += 1;
        continue;
      }
      const put = await to.putIfRev(s.id, 0, s.data, s.updatedAt);
      if (!put.ok) {
        report.skipped += 1;
        continue;
      }
      if (deleted) await to.softDelete(s.id, put.rev, s.deletedAt ?? now);
      report.copied += 1;
    }
  }
  const d = await from.getDefaults();
  if (d && !(await to.getDefaults())) {
    report.defaults = (await to.putDefaultsIfRev(0, d.data, d.updatedAt)).ok;
  }
  return report;
}
