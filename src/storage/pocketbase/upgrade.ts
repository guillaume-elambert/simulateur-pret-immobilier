import { call, detailOf, keyHeaders, PocketBaseError } from './client';
import {
  applyMigrations,
  checkJournal,
  openAdmin,
  readJournal,
  writeProbe,
  type AdminProblem,
} from './migrate';
import { DOCS, MIGRATION_LIST, PROBE_KEY, type Migration } from './schema';

/**
 * Brings an already prepared PocketBase up to the layout this build expects (SPEC §7.3), WITHOUT touching its access
 * key: only the migrations missing from the database's journal are applied (additively), then the schema version is
 * written. The app holds nothing but the access key, which cannot change collections, so the administrator signs in
 * once for this call; the credentials and token are used here and nowhere else (CLAUDE.md rule 8).
 */
export type UpgradeProblem =
  AdminProblem | 'bad_key' | 'schema_missing' | 'schema_too_recent' | 'checksum_mismatch';

export type UpgradeResult =
  | { ok: true; from: number; to: number; applied: string[] }
  | { ok: false; problem: UpgradeProblem; detail?: string };

const fail = (problem: UpgradeProblem, detail?: string): UpgradeResult =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

export async function upgradeSchema(
  rawUrl: string,
  key: string,
  email: string,
  password: string,
  now: string,
  migrations: readonly Migration[] = MIGRATION_LIST,
): Promise<UpgradeResult> {
  try {
    const admin = await openAdmin(rawUrl, email, password);
    if (!admin.ok) return fail(admin.problem, admin.detail);
    const { base, send } = admin;
    const target = migrations.length;

    // The key must belong to this database, or the rules written below would lock the other devices out.
    const probe = await call<{ items: { data: { schemaVersion?: number } | null }[] }>(
      base,
      'GET',
      `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`key="${PROBE_KEY}"`)}&perPage=1&skipTotal=1`,
      { headers: keyHeaders(key) },
    );
    if (probe.status === 404) return fail('schema_missing');
    if (probe.status !== 200) return fail('failed', `${probe.status} ${detailOf(probe.body)}`);
    const row = probe.body.items[0];
    if (!row) return fail('bad_key');
    const from = row.data?.schemaVersion ?? 0;
    if (from > target) return fail('schema_too_recent');

    const applied = await readJournal(send);
    const bad = await checkJournal(applied, migrations);
    if (bad) return fail(bad);

    const recorded = await applyMigrations(send, key, migrations, applied, now, 'pending');
    const written = await writeProbe(send, now, target);
    if (!written.ok) return fail(written.problem);

    const check = await call(base, 'GET', `/api/collections/${DOCS}/records?perPage=1&skipTotal=1`, {
      headers: keyHeaders(key),
    });
    if (check.status !== 200) return fail('failed', detailOf(check.body));
    return { ok: true, from, to: target, applied: recorded };
  } catch (e) {
    if (e instanceof PocketBaseError) return fail('failed', `${e.status} ${e.detail}`);
    return fail('unreachable', e instanceof Error ? e.message : undefined);
  }
}
