// M0b — sqld v0.24.32 over Hrana HTTP: DDL from the client, concurrent compare-and-swap, read-only token.
// Usage: node sqld_cas.mjs <baseUrl> <jwtFile> [roJwtFile] [iterations] [parallel]
import { readFileSync } from 'node:fs';
const base = process.argv[2] ?? 'http://127.0.0.1:8080';
const jwt = readFileSync(process.argv[3], 'utf8').trim();
const roJwt = process.argv[4] && process.argv[4] !== '-' ? readFileSync(process.argv[4], 'utf8').trim() : null;
const ITER = Number(process.argv[5] ?? 200);
const PAR = Number(process.argv[6] ?? 8);
const log = (...a) => console.log(...a);

const arg = (v) => (v === null ? { type: 'null' } : typeof v === 'number' ? { type: 'integer', value: String(v) } : { type: 'text', value: String(v) });
async function exec(sql, args = [], token = jwt) {
  const r = await fetch(base + '/v2/pipeline', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args: args.map(arg) } }, { type: 'close' }] }),
  });
  const j = await r.json().catch(() => null);
  const res = j?.results?.[0];
  if (res?.type === 'ok') return { ok: true, http: r.status, rows: res.response.result.rows, affected: res.response.result.affected_row_count };
  return { ok: false, http: r.status, error: res?.error?.message ?? JSON.stringify(j).slice(0, 160) };
}
const hist = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});

// 1. DDL from the browser-side client: idempotent, one statement per execute
log('DDL create docs        :', JSON.stringify(await exec('CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT)')));
log('DDL create _migrations :', JSON.stringify(await exec('CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, checksum TEXT, applied_at TEXT)')));
log('DDL idempotent replay  :', JSON.stringify(await exec('CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT)')));
log('schema                 :', JSON.stringify((await exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).rows?.map((r) => r[0].value)));

// 2. concurrent CAS : N parallel conditional UPDATEs with the same base revision
const wins = []; const rowsReturned = [];
for (let i = 0; i < ITER; i++) {
  const id = `d${i}-${Math.random().toString(36).slice(2, 8)}`;
  await exec('INSERT INTO docs (id, rev, data) VALUES (?, 1, ?)', [id, '{"v":0}']);
  const rs = await Promise.all(Array.from({ length: PAR }, (_, n) => exec('UPDATE docs SET rev = rev + 1, data = ? WHERE id = ? AND rev = 1 RETURNING rev', [`{"v":${n + 1}}`, id])));
  wins.push(rs.filter((r) => r.ok && r.rows.length === 1).length);
  rowsReturned.push(rs.filter((r) => r.ok && r.affected === 1).length);
  const fin = await exec('SELECT rev FROM docs WHERE id = ?', [id]);
  if (fin.rows[0][0].value !== '2') log('UNEXPECTED final rev', id, JSON.stringify(fin.rows));
}
log(`CAS UPDATE..RETURNING (rows returned per round -> count), iterations=${ITER} parallel=${PAR}:`, JSON.stringify(hist(wins)));
log('CAS by affected_row_count (per round -> count):', JSON.stringify(hist(rowsReturned)));

// 3. permissions: a read-only token must not write; a read-write token can DROP (documented risk)
if (roJwt) {
  log('read-only token SELECT :', JSON.stringify((await exec('SELECT count(*) FROM docs', [], roJwt)).ok));
  log('read-only token INSERT :', JSON.stringify(await exec('INSERT INTO docs (id, rev, data) VALUES (?, 1, ?)', ['ro-test', '{}'], roJwt)));
}
log('rw token DROP of a scratch table:');
await exec('CREATE TABLE IF NOT EXISTS scratch_drop (x)');
log('  drop ->', JSON.stringify(await exec('DROP TABLE scratch_drop')));
