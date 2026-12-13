import { call, detailOf, normalizeUrl, PocketBaseError, type Reply, type UrlProblem } from './client';
import { DOCS, MIGRATIONS, PROBE_KEY, type CollectionDef, type Migration } from './schema';

/**
 * What preparing (`provision`) and upgrading (`upgradeSchema`) a PocketBase share: the administrator session, the
 * journal of applied migrations, and the additive application of a migration. The administrator's credentials and the
 * token they give live in these calls only: never stored, logged or returned (CLAUDE.md rule 8).
 */
export type AdminProblem = UrlProblem | 'unreachable' | 'not_pocketbase' | 'bad_credentials' | 'failed';

export type Send = <T = unknown>(method: string, path: string, body?: unknown) => Promise<Reply<T>>;

export const must = (r: Reply, ok: number[] = [200, 204]) => {
  if (!ok.includes(r.status)) throw new PocketBaseError(r.status, detailOf(r.body));
};

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** What the journal stores for a migration: its id and description, never an access key. */
export const checksumOf = (m: Migration) => sha256Hex(`${m.id}\n${m.description}`);

/** Checks that `base` is a PocketBase and signs in as its administrator. */
export async function openAdmin(
  rawUrl: string,
  email: string,
  password: string,
): Promise<{ ok: true; base: string; send: Send } | { ok: false; problem: AdminProblem; detail?: string }> {
  const n = normalizeUrl(rawUrl);
  if (!n.ok) return { ok: false, problem: n.problem };
  const base = n.url;
  const health = await call<{ code?: number }>(base, 'GET', '/api/health');
  if (health.status !== 200 || (health.body as { code?: number } | null)?.code !== 200) {
    return { ok: false, problem: 'not_pocketbase' };
  }
  const auth = await call<{ token?: string }>(
    base,
    'POST',
    '/api/collections/_superusers/auth-with-password',
    {
      body: { identity: email, password },
    },
  );
  if (auth.status === 400 || auth.status === 401) return { ok: false, problem: 'bad_credentials' };
  if (auth.status !== 200 || !auth.body.token)
    return { ok: false, problem: 'failed', detail: detailOf(auth.body) };
  const admin = { authorization: auth.body.token };
  return { ok: true, base, send: (method, path, body) => call(base, method, path, { body, headers: admin }) };
}

interface Collection {
  id: string;
  name: string;
  fields: { name: string }[];
  indexes?: string[];
}

/** Applied migrations (id → checksum). A missing journal means none was applied. */
export async function readJournal(send: Send): Promise<Map<string, string>> {
  const applied = new Map<string, string>();
  if ((await send('GET', `/api/collections/${MIGRATIONS}`)).status !== 200) return applied;
  const rows = await send<{ items: { migrationId: string; checksum: string }[] }>(
    'GET',
    `/api/collections/${MIGRATIONS}/records?perPage=200&skipTotal=1`,
  );
  must(rows);
  for (const r of rows.body.items) applied.set(r.migrationId, r.checksum);
  return applied;
}

/** A journal that knows a migration this build does not, or whose checksum differs: leave the database alone. */
export async function checkJournal(
  applied: ReadonlyMap<string, string>,
  migrations: readonly Migration[],
): Promise<'schema_too_recent' | 'checksum_mismatch' | null> {
  const known = new Set(migrations.map((m) => m.id));
  if ([...applied.keys()].some((id) => !known.has(id))) return 'schema_too_recent';
  for (const m of migrations) {
    const sum = applied.get(m.id);
    if (sum !== undefined && sum !== (await checksumOf(m))) return 'checksum_mismatch';
  }
  return null;
}

const indexName = (sql: string) => /INDEX\s+[`"[]?([A-Za-z0-9_]+)/i.exec(sql)?.[1]?.toLowerCase();

const RULES = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'] as const;
const pause = () => new Promise((r) => setTimeout(r, 40 + Math.random() * 120));

/**
 * Creates the collection, or adds to the existing one what is missing (fields, indexes); rules only when given and
 * different. Two clients can do this at once, and the loser of a race is refused ("duplicate column", "already
 * exists"): so a refusal is never final by itself. The collection is read again, and if nothing is missing any more
 * the other client got there first and the job is done; otherwise it is retried.
 */
async function applyCollection(send: Send, def: CollectionDef) {
  let last: Reply = { status: 0, body: null };
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (attempt > 0) await pause();
    const cur = await send<Collection & Record<string, unknown>>('GET', `/api/collections/${def.name}`);
    if (cur.status === 404) {
      last = await send('POST', '/api/collections', def);
      if (last.status === 200) return;
      continue;
    }
    must(cur);
    const haveFields = new Set(cur.body.fields.map((f) => f.name));
    const haveIndexes = new Set((cur.body.indexes ?? []).map(indexName));
    const addFields = def.fields.filter((f) => !haveFields.has(String(f.name)));
    const addIndexes = def.indexes.filter((i) => !haveIndexes.has(indexName(i)));
    const rules = RULES.filter((r) => def[r] !== undefined && def[r] !== cur.body[r]);
    if (addFields.length === 0 && addIndexes.length === 0 && rules.length === 0) return; // converged
    const patch: Record<string, unknown> = {
      fields: [...cur.body.fields, ...addFields],
      indexes: [...(cur.body.indexes ?? []), ...addIndexes],
    };
    for (const r of rules) patch[r] = def[r];
    last = await send('PATCH', `/api/collections/${def.name}`, patch);
    if (last.status === 200) return;
  }
  must(last);
}

/**
 * Applies `migrations` in order and records each in the journal. Idempotent (every step is additive), which is also the
 * protection against two clients upgrading at once: both converge to the same layout, and the journal's unique index
 * lets only one record each migration (the other finds it there). Returns the ids this call recorded.
 */
export async function applyMigrations(
  send: Send,
  key: string,
  migrations: readonly Migration[],
  applied: ReadonlyMap<string, string>,
  now: string,
  scope: 'all' | 'pending',
): Promise<string[]> {
  const recorded: string[] = [];
  for (const m of migrations) {
    if (scope === 'pending' && applied.has(m.id)) continue;
    for (const def of m.collections(key)) await applyCollection(send, def);
    if (applied.has(m.id)) continue;
    const sum = await checksumOf(m);
    const r = await send('POST', `/api/collections/${MIGRATIONS}/records`, {
      migrationId: m.id,
      checksum: sum,
      appliedAt: now,
    });
    if (r.status === 200) recorded.push(m.id);
    else if ((await readJournal(send)).get(m.id) !== sum) must(r); // not recorded by anyone: a real failure
  }
  return recorded;
}

/** The witness row: it tells a wrong key from an empty base, and carries the schema version of the database. */
export async function writeProbe(
  send: Send,
  now: string,
  schemaVersion: number,
): Promise<{ ok: true } | { ok: false; problem: 'schema_too_recent' }> {
  const found = (
    await send<{ items: { id: string; rev: number; data: { schemaVersion?: number } | null }[] }>(
      'GET',
      `/api/collections/${DOCS}/records?filter=${encodeURIComponent(`key="${PROBE_KEY}"`)}&perPage=1&skipTotal=1`,
    )
  ).body.items?.[0];
  if (found && (found.data?.schemaVersion ?? 0) > schemaVersion)
    return { ok: false, problem: 'schema_too_recent' };
  const row = {
    key: PROBE_KEY,
    kind: 'probe',
    rev: (found?.rev ?? 0) + 1,
    prevRev: found?.rev ?? 0,
    dataVersion: 1,
    data: { schemaVersion },
    deleted: false,
    deletedAt: '',
    stamp: now,
  };
  must(
    found
      ? await send('PATCH', `/api/collections/${DOCS}/records/${found.id}`, row)
      : await send('POST', `/api/collections/${DOCS}/records`, row),
  );
  return { ok: true };
}
