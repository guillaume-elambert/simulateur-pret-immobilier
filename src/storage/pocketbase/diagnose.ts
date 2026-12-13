import { call, detailOf, keyHeaders, NetworkError, normalizeUrl, type UrlProblem } from './client';
import { DOCS, PROBE_KEY, SCHEMA_VERSION } from './schema';

/**
 * Connection test in plain terms (SPEC §7.7). The order matters: each step rules out one cause.
 * - `bad_key`: PocketBase answers a wrong key with an EMPTY LIST and status 200, so only the missing witness row tells.
 * - `unreachable` covers network down, CORS refused and mixed content blocked by the browser: `fetch` does not say which.
 */
export type DiagnoseProblem =
  | UrlProblem
  | 'unreachable'
  | 'not_pocketbase'
  | 'schema_missing'
  | 'bad_key'
  | 'batch_disabled'
  | 'schema_too_recent'
  | 'unexpected';

export type Diagnosis =
  { ok: true; url: string; schemaVersion: number } | { ok: false; problem: DiagnoseProblem; detail?: string };

const no = (problem: DiagnoseProblem, detail?: string): Diagnosis =>
  detail === undefined ? { ok: false, problem } : { ok: false, problem, detail };

export async function diagnose(rawUrl: string, key: string): Promise<Diagnosis> {
  const n = normalizeUrl(rawUrl);
  if (!n.ok) return no(n.problem);
  const base = n.url;
  const headers = keyHeaders(key);
  try {
    const health = await call<{ code?: number }>(base, 'GET', '/api/health');
    if (health.status !== 200 || (health.body as { code?: number } | null)?.code !== 200) {
      return no('not_pocketbase');
    }
    const filter = encodeURIComponent(`key="${PROBE_KEY}"`);
    const probe = await call<{ items: { id: string; data: { schemaVersion?: number } | null }[] }>(
      base,
      'GET',
      `/api/collections/${DOCS}/records?filter=${filter}&perPage=1&skipTotal=1`,
      { headers },
    );
    if (probe.status === 404) return no('schema_missing');
    if (probe.status !== 200) return no('unexpected', `${probe.status} ${detailOf(probe.body)}`);
    const row = probe.body.items[0];
    if (!row) return no('bad_key');
    const schemaVersion = row.data?.schemaVersion ?? 0;
    if (schemaVersion > SCHEMA_VERSION) return no('schema_too_recent');
    // A batch that the rules are certain to refuse (stale `prevRev`): 400 = batch works, 403 = batch switched off.
    const batch = await call(base, 'POST', '/api/batch', {
      headers,
      body: {
        requests: [
          {
            method: 'PATCH',
            url: `/api/collections/${DOCS}/records/${row.id}`,
            body: { prevRev: -1, rev: 0 },
          },
        ],
      },
    });
    if (batch.status === 403 || batch.status === 404) return no('batch_disabled');
    if (batch.status !== 400) return no('unexpected', `batch ${batch.status}`);
    return { ok: true, url: base, schemaVersion };
  } catch (e) {
    if (e instanceof NetworkError) return no('unreachable');
    return no('unexpected', e instanceof Error ? e.message : undefined);
  }
}
