// M0b — PocketBase realtime (SSE) with header-based access rules.
// Usage: node pb_sse.mjs <baseUrl> <passwordFile>
import { readFileSync } from 'node:fs';
const base = process.argv[2] ?? 'http://127.0.0.1:8090';
const pw = readFileSync(process.argv[3], 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = { 'content-type': 'application/json' };

const auth = await (await fetch(base + '/api/collections/_superusers/auth-with-password', { method: 'POST', headers: J, body: JSON.stringify({ identity: 'admin@test.local', password: pw }) })).json();
const adm = { Authorization: auth.token, ...J };

// a collection with a header rule, as in pb_cas.mjs, but with a fresh key
const KEY = 'sse-' + Math.random().toString(36).slice(2);
const rule = `@request.headers.x_key = "${KEY}"`;
const imp = await fetch(base + '/api/collections/import', { method: 'PUT', headers: adm, body: JSON.stringify({ deleteMissing: false, collections: [{ name: 'ssedocs', type: 'base', fields: [{ name: 'v', type: 'number' }], listRule: rule, viewRule: rule, createRule: rule, updateRule: rule, deleteRule: rule }] }) });
console.log('import', imp.status);

async function openStream() {
  const events = [];
  const ac = new AbortController();
  const res = await fetch(base + '/api/realtime', { headers: { Accept: 'text/event-stream' }, signal: ac.signal });
  console.log('GET /api/realtime', res.status, res.headers.get('content-type'));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let resolveConnect;
  const connected = new Promise((r) => (resolveConnect = r));
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
          const ev = {}; for (const l of chunk.split('\n')) { const m = /^(\w+):\s?(.*)$/.exec(l); if (m) ev[m[1]] = m[2]; }
          events.push(ev);
          if (ev.event === 'PB_CONNECT') resolveConnect(JSON.parse(ev.data).clientId);
        }
      }
    } catch { /* aborted */ }
  })();
  const clientId = await connected;
  return { clientId, events, close: () => ac.abort() };
}

async function scenario(label, options) {
  const s = await openStream();
  const sub = await fetch(base + '/api/realtime', { method: 'POST', headers: J, body: JSON.stringify({ clientId: s.clientId, subscriptions: [options ? 'ssedocs/*?options=' + encodeURIComponent(JSON.stringify(options)) : 'ssedocs/*'] }) });
  console.log(`[${label}] subscribe POST`, sub.status);
  await sleep(300);
  const c = await fetch(base + '/api/collections/ssedocs/records', { method: 'POST', headers: { ...J, 'x-key': KEY }, body: JSON.stringify({ v: 1 }) });
  const rec = await c.json();
  await fetch(base + '/api/collections/ssedocs/records/' + rec.id, { method: 'PATCH', headers: { ...J, 'x-key': KEY }, body: JSON.stringify({ v: 2 }) });
  await sleep(800);
  const got = s.events.filter((e) => e.event && e.event.startsWith('ssedocs/')).map((e) => `${e.event}:${JSON.parse(e.data).action}`);
  console.log(`[${label}] events received:`, JSON.stringify(got));
  s.close();
}

await scenario('no options (rule cannot see the header)', null);
await scenario('options.headers x-key', { headers: { 'x-key': KEY } });
await scenario('options.headers x_key', { headers: { x_key: KEY } });
await scenario('options.headers wrong key', { headers: { 'x-key': 'nope' } });
