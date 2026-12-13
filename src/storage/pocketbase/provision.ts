import { call, detailOf, keyHeaders, normalizeUrl, PocketBaseError, type UrlProblem } from './client';
import { DOCS, MIGRATION_LIST, MIGRATIONS, PROBE_KEY, SCHEMA_VERSION } from './schema';

/**
 * Prepares a PocketBase instance for the app (ADR-010): creates the collections, records the migrations, turns the
 * batch API on, and generates the access key. The superuser credentials and the token they give are used for this call
 * only: they are never stored, logged or returned (CLAUDE.md rule 8).
 */
export type ProvisionProblem =
  | UrlProblem
  | 'unreachable'
  | 'not_pocketbase'
  | 'bad_credentials'
  | 'schema_too_recent'
  | 'checksum_mismatch'
  | 'failed';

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

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const fail = (problem: ProvisionProblem, detail?: string): ProvisionResult =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

interface Collection {
  id: string;
  name: string;
  fields: { name: string }[];
}

export async function provision(
  rawUrl: string,
  email: string,
  password: string,
  now: string,
): Promise<ProvisionResult> {
  const n = normalizeUrl(rawUrl);
  if (!n.ok) return fail(n.problem);
  const base = n.url;
  try {
    const health = await call<{ code?: number }>(base, 'GET', '/api/health');
    if (health.status !== 200 || (health.body as { code?: number } | null)?.code !== 200) {
      return fail('not_pocketbase');
    }
    const auth = await call<{ token?: string }>(
      base,
      'POST',
      '/api/collections/_superusers/auth-with-password',
      {
        body: { identity: email, password },
      },
    );
    if (auth.status === 400 || auth.status === 401) return fail('bad_credentials');
    if (auth.status !== 200 || !auth.body.token) return fail('failed', detailOf(auth.body));
    const admin = { authorization: auth.body.token };
    const send = <T>(method: string, path: string, body?: unknown) =>
      call<T>(base, method, path, { body, headers: admin });
    const must = (r: { status: number; body: unknown }, ok: number[] = [200, 204]) => {
      if (!ok.includes(r.status)) throw new PocketBaseError(r.status, detailOf(r.body));
    };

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
    const existing = await send<Collection>('GET', `/api/collections/${DOCS}`);
    const keyReplaced = existing.status === 200;

    // A journal that knows a migration this client does not, or whose checksum differs: leave the database alone.
    const applied = new Map<string, string>();
    if ((await send('GET', `/api/collections/${MIGRATIONS}`)).status === 200) {
      const rows = await send<{ items: { migrationId: string; checksum: string }[] }>(
        'GET',
        `/api/collections/${MIGRATIONS}/records?perPage=200&skipTotal=1`,
      );
      must(rows);
      for (const r of rows.body.items) applied.set(r.migrationId, r.checksum);
    }
    const known = new Set(MIGRATION_LIST.map((m) => m.id));
    if ([...applied.keys()].some((id) => !known.has(id))) return fail('schema_too_recent');
    for (const m of MIGRATION_LIST) {
      const sum = applied.get(m.id);
      if (sum !== undefined && sum !== (await sha256Hex(`${m.id}\n${m.description}`)))
        return fail('checksum_mismatch');
    }

    for (const m of MIGRATION_LIST) {
      for (const def of m.collections(key)) {
        const cur = await send<Collection>('GET', `/api/collections/${def.name}`);
        if (cur.status === 404) must(await send('POST', '/api/collections', def));
        else {
          must(cur);
          // Existing collection: additive. Rules carry the (new) key; missing fields are added, none is removed.
          const have = new Set(cur.body.fields.map((f) => f.name));
          const fields = [...cur.body.fields, ...def.fields.filter((f) => !have.has(String(f.name)))];
          must(
            await send('PATCH', `/api/collections/${def.name}`, {
              fields,
              listRule: def.listRule,
              viewRule: def.viewRule,
              createRule: def.createRule,
              updateRule: def.updateRule,
              deleteRule: def.deleteRule,
            }),
          );
        }
      }
      if (!applied.has(m.id)) {
        must(
          await send('POST', `/api/collections/${MIGRATIONS}/records`, {
            migrationId: m.id,
            checksum: await sha256Hex(`${m.id}\n${m.description}`),
            appliedAt: now,
          }),
        );
      }
    }

    // The witness row (a wrong key answers an empty list, so this row is how a key is recognised) and schema version.
    const probe = await send<{ items: { id: string; data: { schemaVersion?: number } | null }[] }>(
      'GET',
      `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`key="${PROBE_KEY}"`)}&perPage=1&skipTotal=1`,
    );
    must(probe);
    const found = probe.body.items[0];
    if (found && (found.data?.schemaVersion ?? 0) > SCHEMA_VERSION) return fail('schema_too_recent');
    const probeRow = {
      key: PROBE_KEY,
      kind: 'probe',
      rev: found ? 2 : 1,
      prevRev: 0,
      dataVersion: 1,
      data: { schemaVersion: SCHEMA_VERSION },
      deleted: false,
      deletedAt: '',
      stamp: now,
    };
    must(
      found
        ? await send('PATCH', `/api/collections/${DOCS}/records/${found.id}`, probeRow)
        : await send('POST', `/api/collections/${DOCS}/records`, probeRow),
    );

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
