// M0b — PocketBase v0.40.6: CORS/rules behaviour and concurrent compare-and-swap.
// Usage: node pb_cas.mjs <baseUrl> <passwordFile> [iterations] [parallel]
import { readFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://127.0.0.1:8090';
const pw = readFileSync(process.argv[3], 'utf8').trim();
const ITER = Number(process.argv[4] ?? 200);
const PAR = Number(process.argv[5] ?? 8);
const KEY = 'k-' + Math.random().toString(36).slice(2);
const log = (...a) => console.log(...a);

const j = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* empty */ }
  return { status: r.status, data };
};

// 1. superuser token (kept in memory only)
const auth = await j('POST', '/api/collections/_superusers/auth-with-password', { identity: 'admin@test.local', password: pw });
if (auth.status !== 200) { log('auth failed', auth.status); process.exit(1); }
const T = auth.data.token;
const adm = { Authorization: T };

// 2. enable batch
log('settings batch', (await j('PATCH', '/api/settings', { batch: { enabled: true, maxRequests: 50, timeout: 3, maxBodySize: 0 } }, adm)).status);

// 3. additive import of the collections
const rule = `@request.headers.x_key = "${KEY}"`;
const collections = [
  {
    name: 'docs', type: 'base',
    fields: [
      { name: 'key', type: 'text', required: true },
      { name: 'rev', type: 'number' },
      { name: 'prevRev', type: 'number' },
      { name: 'data', type: 'json' },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_docs_key ON docs (key)'],
    listRule: rule, viewRule: rule, createRule: rule, deleteRule: rule,
    updateRule: `${rule} && @request.body.prevRev = rev && @request.body.rev > rev`,
  },
  {
    name: 'revisions', type: 'base',
    fields: [
      { name: 'docId', type: 'text', required: true },
      { name: 'rev', type: 'number', required: true },
      { name: 'data', type: 'json' },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_rev_doc ON revisions (docId, rev)'],
    listRule: rule, viewRule: rule, createRule: rule,
  },
];
const imp = await j('PUT', '/api/collections/import', { collections, deleteMissing: false }, adm);
log('import', imp.status, imp.status === 204 ? '' : JSON.stringify(imp.data).slice(0, 300));

const kh = { x_key: KEY };
const khd = { 'x-key': KEY };

// 4. key behaviour
const c1 = await j('POST', '/api/collections/docs/records', { key: 'probe', rev: 1, prevRev: 0, data: { a: 1 } }, khd);
log('create with right key', c1.status);
const cBad = await j('POST', '/api/collections/docs/records', { key: 'probe2', rev: 1, prevRev: 0 }, { 'x-key': 'wrong' });
log('create with wrong key', cBad.status);
const lBad = await j('GET', '/api/collections/docs/records', undefined, { 'x-key': 'wrong' });
log('list with wrong key', lBad.status, 'items=', lBad.data?.items?.length, 'totalItems=', lBad.data?.totalItems);
const lOk = await j('GET', '/api/collections/docs/records', undefined, khd);
log('list with right key', lOk.status, 'items=', lOk.data?.items?.length);
const vBad = await j('GET', `/api/collections/docs/records/${c1.data.id}`, undefined, { 'x-key': 'wrong' });
log('view with wrong key', vBad.status);
const uBad = await j('PATCH', `/api/collections/docs/records/${c1.data.id}`, { prevRev: 1, rev: 2 }, { 'x-key': 'wrong' });
log('update with wrong key', uBad.status);
const noHdr = await j('GET', '/api/collections/docs/records');
log('list without key header', noHdr.status, 'items=', noHdr.data?.items?.length);

// 5. concurrent CAS
async function fresh(i) {
  const r = await j('POST', '/api/collections/docs/records', { key: `d${i}-${Math.random().toString(36).slice(2)}`, rev: 1, prevRev: 0, data: { v: 0 } }, khd);
  return r.data.id;
}
const hist = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});

async function runUnit() {
  const wins = []; const statuses = {};
  for (let i = 0; i < ITER; i++) {
    const id = await fresh(i);
    const rs = await Promise.all(Array.from({ length: PAR }, (_, n) =>
      j('PATCH', `/api/collections/docs/records/${id}`, { prevRev: 1, rev: 2, data: { v: n + 1 } }, khd)));
    const ok = rs.filter((r) => r.status === 200).length;
    wins.push(ok);
    for (const r of rs) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
  }
  return { wins: hist(wins), statuses };
}

async function runBatch() {
  const wins = []; const statuses = {}; const inner = {};
  for (let i = 0; i < ITER; i++) {
    const id = await fresh(i);
    const rs = await Promise.all(Array.from({ length: PAR }, (_, n) =>
      j('POST', '/api/batch', { requests: [{ method: 'PATCH', url: `/api/collections/docs/records/${id}`, body: { prevRev: 1, rev: 2, data: { v: n + 1 } } }] }, khd)));
    const ok = rs.filter((r) => r.status === 200).length;
    wins.push(ok);
    for (const r of rs) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
    const final = await j('GET', `/api/collections/docs/records/${id}`, undefined, khd);
    inner[`rev=${final.data?.rev}`] = (inner[`rev=${final.data?.rev}`] ?? 0) + 1;
  }
  return { wins: hist(wins), statuses, finalRev: inner };
}

async function runBatchUnique() {
  // batch = [insert revision (docId, rev=2), update doc]; UNIQUE(docId, rev) must arbitrate.
  const wins = []; const statuses = {};
  for (let i = 0; i < ITER; i++) {
    const id = await fresh(i);
    const rs = await Promise.all(Array.from({ length: PAR }, (_, n) =>
      j('POST', '/api/batch', {
        requests: [
          { method: 'POST', url: '/api/collections/revisions/records', body: { docId: id, rev: 2, data: { v: n + 1 } } },
          { method: 'PATCH', url: `/api/collections/docs/records/${id}`, body: { prevRev: 1, rev: 2, data: { v: n + 1 } } },
        ],
      }, khd)));
    const ok = rs.filter((r) => r.status === 200).length;
    wins.push(ok);
    for (const r of rs) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
  }
  return { wins: hist(wins), statuses };
}

async function runUniqueOnly() {
  // no rule on rev at all: only UNIQUE(docId, rev) on an append-only table, plain POST.
  const wins = []; const statuses = {};
  for (let i = 0; i < ITER; i++) {
    const docId = 'u' + i + Math.random().toString(36).slice(2, 8);
    const rs = await Promise.all(Array.from({ length: PAR }, (_, n) =>
      j('POST', '/api/collections/revisions/records', { docId, rev: 2, data: { v: n } }, khd)));
    wins.push(rs.filter((r) => r.status === 200).length);
    for (const r of rs) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
  }
  return { wins: hist(wins), statuses };
}

log(`iterations=${ITER} parallel=${PAR}`);
log('UNIT PATCH   (successes per round -> count):', JSON.stringify(await runUnit()));
log('BATCH PATCH  :', JSON.stringify(await runBatch()));
log('BATCH + UNIQUE(docId,rev):', JSON.stringify(await runBatchUnique()));
log('UNIQUE only (append-only POST):', JSON.stringify(await runUniqueOnly()));
