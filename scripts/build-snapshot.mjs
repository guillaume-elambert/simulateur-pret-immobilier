// Builds public/data/communes.json from two files fetched beforehand (ADR-001):
//   node scripts/build-snapshot.mjs <geo_all.json> <zonage.csv> [out.json]
// geo_all.json: https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,codeDepartement,population&format=json
// zonage.csv:   https://www.data.gouv.fr/fr/datasets/r/13f7282b-8a25-43ab-9713-8bb4e476df55
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [geoPath, csvPath, out = 'public/data/communes.json'] = process.argv.slice(2);
if (!geoPath || !csvPath) { console.error('usage: build-snapshot.mjs <geo.json> <zonage.csv> [out]'); process.exit(2); }
const EXPECTED_SHA = '6c66990d9d21571727f232545a86022b0ceb46a5c10524df9585a26ff134b18c'; // 2026-06-26 vintage
const ZONES = { Abis: 'A_bis', A: 'A', B1: 'B1', B2: 'B2', C: 'C' };

const csvBytes = readFileSync(csvPath);
const sha256 = createHash('sha256').update(csvBytes).digest('hex');
const lines = csvBytes.toString('utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
const header = lines.shift().split(';');
const zoneByCode = new Map();
for (const l of lines) {
  const cols = l.split(';');
  const z = ZONES[cols[cols.length - 1].trim()]; // last column BY POSITION: its name is dated and changes yearly
  if (!z) throw new Error(`unknown zone value in line: ${l}`);
  zoneByCode.set(cols[0].trim(), z);
}
const geo = JSON.parse(readFileSync(geoPath, 'utf8'));
const counts = { A_bis: 0, A: 0, B1: 0, B2: 0, C: 0, unsupported: 0 };
const rows = geo.map((c) => {
  const zone = zoneByCode.get(c.code) ?? null; // null = outside the ABC zoning (overseas collectivities)
  counts[zone ?? 'unsupported']++;
  return [c.code, c.nom, c.codesPostaux ?? [], c.population ?? 0, zone, c.codeDepartement];
});
const missing = [...zoneByCode.keys()].filter((k) => !geo.some((c) => c.code === k));
if (missing.length) throw new Error(`zoning codes absent from geo: ${missing.slice(0, 5)}`);
rows.sort((a, b) => a[0].localeCompare(b[0]));
const meta = {
  generatedFrom: { geo: 'https://geo.api.gouv.fr/communes', zonage: 'https://www.data.gouv.fr/fr/datasets/r/13f7282b-8a25-43ab-9713-8bb4e476df55' },
  zoningColumn: header[header.length - 1], zoningSha256: sha256, zoningShaMatchesExpected: sha256 === EXPECTED_SHA,
  communes: rows.length, counts,
};
writeFileSync(out, JSON.stringify({ meta, rows }));
console.log(JSON.stringify(meta, null, 2));
