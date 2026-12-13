import { call, detailOf, keyHeaders, PocketBaseError } from './client';
import {
  applyMigrations,
  checkJournal,
  must,
  openAdmin,
  readJournal,
  writeProbe,
  type AdminProblem,
} from './migrate';
import { DOCS, MIGRATION_LIST, type Migration } from './schema';

/**
 * Prepares a PocketBase instance for the app (ADR-010): creates the collections, records the migrations, turns the
 * batch API on, and generates the access key. The superuser credentials and the token they give are used for this call
 * only: they are never stored, logged or returned (CLAUDE.md rule 8). To bring an already prepared database up to a
 * newer layout WITHOUT changing its key, see `upgradeSchema`.
 */
export type ProvisionProblem = AdminProblem | 'schema_too_recent' | 'checksum_mismatch';

export type ProvisionResult =
  | {
      ok: true;
      /** The access key: what devices need, with the URL, to use the database. */
      key: string;
      /** The collections were already there: the previous key has been replaced and other devices must reconnect. */
      keyReplaced: boolean;
    }
  | { ok: false; problem: ProvisionProblem; detail?: string };

/** 256 random bits in base64url: no character that could break out of the quoted rule string. */
export function generateKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const fail = (problem: ProvisionProblem, detail?: string): ProvisionResult =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

export async function provision(
  rawUrl: string,
  email: string,
  password: string,
  now: string,
  migrations: readonly Migration[] = MIGRATION_LIST,
): Promise<ProvisionResult> {
  try {
    const admin = await openAdmin(rawUrl, email, password);
    if (!admin.ok) return fail(admin.problem, admin.detail);
    const { base, send } = admin;

    // The batch API is how writes are made atomic: switch it on only if it is off.
    const settings = await send<{ batch?: { enabled?: boolean } }>('GET', '/api/settings');
    must(settings);
    if (settings.body.batch?.enabled !== true) {
      must(
        await send('PATCH', '/api/settings', {
          batch: { enabled: true, maxRequests: 50, timeout: 3, maxBodySize: 0 },
        }),
      );
    }

    const key = generateKey();
    const keyReplaced = (await send('GET', `/api/collections/${DOCS}`)).status === 200;

    const applied = await readJournal(send);
    const bad = await checkJournal(applied, migrations);
    if (bad) return fail(bad);
    // Every migration is applied again (they are idempotent): the access rules must carry the NEW key.
    await applyMigrations(send, key, migrations, applied, now, 'all');
    const probe = await writeProbe(send, now, migrations.length);
    if (!probe.ok) return fail(probe.problem);

    // Last: prove the new key works against the rules just written.
    const check = await call(base, 'GET', `/api/collections/${DOCS}/records?perPage=1&skipTotal=1`, {
      headers: keyHeaders(key),
    });
    if (check.status !== 200) return fail('failed', detailOf(check.body));
    return { ok: true, key, keyReplaced };
  } catch (e) {
    if (e instanceof PocketBaseError) return fail('failed', `${e.status} ${e.detail}`);
    return fail('unreachable', e instanceof Error ? e.message : undefined);
  }
}
