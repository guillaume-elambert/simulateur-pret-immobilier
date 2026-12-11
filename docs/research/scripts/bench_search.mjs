import { readFileSync } from 'node:fs';
const geo = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const t0 = performance.now();
const idx = geo.map((c) => ({ c, n: norm(c.nom), cps: c.codesPostaux ?? [], pop: c.population ?? 0 }));
console.log('index build ms', (performance.now() - t0).toFixed(1), 'n =', idx.length);
function search(q, limit = 6) {
  const nq = norm(q);
  if (!nq) return [];
  const isCp = /^\d{2,5}$/.test(nq);
  const toks = nq.split(' ');
  const out = [];
  for (const e of idx) {
    let score = 0;
    if (isCp) { if (e.cps.some((p) => p.startsWith(nq))) score = e.cps.includes(nq) ? 3 : 2; }
    else if (e.n === nq) score = 4;
    else if (e.n.startsWith(nq)) score = 3;
    else if (toks.every((t) => e.n.split(' ').some((w) => w.startsWith(t)))) score = 2;
    if (score) out.push([score, e.pop, e]);
  }
  out.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  return out.slice(0, limit).map(([s, , e]) => `${e.c.nom} (${e.cps[0] ?? '—'}${e.cps.length > 1 ? '+' : ''}) ${e.c.code}`);
}
for (const q of ['chambery', 'Chambéry', 'saint denis', 'st denis', 'sainte col', 'paris 15', 'lyon', '73000', '7300', '13001', '97400', 'Fort de France', "l'abergement", 'mamoudzou']) {
  const t = performance.now(); const r = search(q); const ms = performance.now() - t;
  console.log(`${q.padEnd(16)} ${ms.toFixed(2).padStart(6)} ms  ->`, r.slice(0, 4).join(' | '));
}
