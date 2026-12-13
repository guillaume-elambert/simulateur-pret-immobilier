// Builds public/data/communes.json (ADR-001) from two official open-data sources, fetched at build time:
//   - communes (name, postcodes, population, département): https://geo.api.gouv.fr/communes
//   - ABC zoning: the latest "Liste ensemble des communes" CSV of the data.gouv.fr dataset
//     `liste-des-communes-selon-le-zonage-abc`, found through the data.gouv.fr API (no file id, hash or date is kept
//     here: a new zoning order publishes a new file in the same dataset and is picked up by the next build).
//
//   node scripts/build-snapshot.mjs                       fetch everything, write public/data/communes.json
//   node scripts/build-snapshot.mjs --keep-on-failure     same, but keep the existing file if a source is unreachable
//   node scripts/build-snapshot.mjs <geo.json> <zonage.csv> [out.json]   offline, from two files fetched beforehand
//
// Environment (all optional): ZONING_DATASET (dataset slug), ZONING_TITLE (regexp the CSV's title must match),
// GEO_API (base address of the communes API), DATAGOUV_API (base address of the data.gouv.fr API).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const DATASET = process.env.ZONING_DATASET ?? 'liste-des-communes-selon-le-zonage-abc';
const TITLE = new RegExp(process.env.ZONING_TITLE ?? '^Liste ensemble des communes', 'i');
const GEO_API = process.env.GEO_API ?? 'https://geo.api.gouv.fr';
const DATAGOUV_API = process.env.DATAGOUV_API ?? 'https://www.data.gouv.fr/api/1';
// The zoning file spells zones like this; anything else is an error, never a guess.
const ZONES = { Abis: 'A_bis', A: 'A', B1: 'B1', B2: 'B2', C: 'C' };

const args = process.argv.slice(2);
const keepOnFailure = args.includes('--keep-on-failure');
const [geoPath, csvPath, offlineOut] = args.filter((a) => !a.startsWith('--'));
const out = offlineOut ?? 'public/data/communes.json';

async function get(url, as) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return as === 'json' ? res.json() : Buffer.from(await res.arrayBuffer());
}

/** The most recently modified CSV of the dataset whose title looks like the full communes list. */
async function latestZoning() {
  const ds = await get(`${DATAGOUV_API}/datasets/${DATASET}/`, 'json');
  const candidates = ds.resources
    .filter((r) => r.format?.toLowerCase() === 'csv' && TITLE.test(r.title))
    .sort((a, b) => b.last_modified.localeCompare(a.last_modified));
  if (!candidates.length) throw new Error(`no CSV matching ${TITLE} in dataset ${DATASET}`);
  const r = candidates[0];
  return { bytes: await get(r.url, 'bytes'), source: { dataset: ds.page, resource: r.url, title: r.title, lastModified: r.last_modified } };
}

async function inputs() {
  if (geoPath && csvPath) {
    return { geo: JSON.parse(readFileSync(geoPath, 'utf8')), csv: readFileSync(csvPath), source: { files: [geoPath, csvPath] } };
  }
  const geoUrl = `${GEO_API}/communes?fields=nom,code,codesPostaux,codeDepartement,population&format=json`;
  const [geo, zoning] = await Promise.all([get(geoUrl, 'json'), latestZoning()]);
  return { geo, csv: zoning.bytes, source: { geo: geoUrl, zonage: zoning.source } };
}

let data;
try {
  data = await inputs();
} catch (e) {
  if (keepOnFailure && existsSync(out)) {
    console.warn(`communes snapshot not refreshed (${e.message}); keeping ${out}`);
    process.exit(0);
  }
  throw e;
}
const { geo, csv, source } = data;

const sha256 = createHash('sha256').update(csv).digest('hex');
const lines = csv.toString('utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
const header = lines.shift().split(';');
const zoneByCode = new Map();
for (const l of lines) {
  const cols = l.split(';');
  const z = ZONES[cols[cols.length - 1].trim()]; // last column BY POSITION: its name is dated and changes with each order
  if (!z) throw new Error(`unknown zone value in line: ${l}`);
  zoneByCode.set(cols[0].trim(), z);
}
const known = new Set(geo.map((c) => c.code));
const counts = { A_bis: 0, A: 0, B1: 0, B2: 0, C: 0, unsupported: 0 };
const rows = geo.map((c) => {
  const zone = zoneByCode.get(c.code) ?? null; // null = outside the ABC zoning (overseas collectivities)
  counts[zone ?? 'unsupported']++;
  return [c.code, c.nom, c.codesPostaux ?? [], c.population ?? 0, zone, c.codeDepartement];
});
// Checks that need no remembered number: every zoning line must name a known commune, and every zone must be used.
const missing = [...zoneByCode.keys()].filter((k) => !known.has(k));
if (missing.length) throw new Error(`zoning codes absent from geo: ${missing.slice(0, 5)}`);
const empty = Object.entries(counts).filter(([k, n]) => k !== 'unsupported' && n === 0).map(([k]) => k);
if (empty.length) throw new Error(`no commune in zone(s) ${empty}: the zoning file was not read as expected`);
rows.sort((a, b) => a[0].localeCompare(b[0]));
const meta = {
  generatedFrom: source,
  zoningColumn: header[header.length - 1],
  zoningSha256: sha256, // what was read, recorded for traceability (not compared with anything)
  communes: rows.length,
  counts,
};
writeFileSync(out, JSON.stringify({ meta, rows }));
console.log(JSON.stringify(meta, null, 2));
