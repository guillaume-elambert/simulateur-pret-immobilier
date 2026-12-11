export type Zone = 'A_bis' | 'A' | 'B1' | 'B2' | 'C';
export interface Commune {
  code: string;
  name: string;
  postalCodes: string[];
  population: number;
  /** null = outside the ABC zoning (overseas collectivities): never defaulted to C. */
  zone: Zone | null;
  department: string;
}
export type Row = [string, string, string[], number, Zone | null, string];
export interface Snapshot {
  meta: { zoningColumn: string; zoningSha256: string; communes: number };
  rows: Row[];
}

export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[’'`-]/g, ' ')
    .replace(/\bsts\b/g, 'saintes')
    .replace(/\bste\b/g, 'sainte')
    .replace(/\bst\b/g, 'saint')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Index {
  communes: Commune[];
  norm: string[];
  byCode: Map<string, Commune>;
}

export function buildIndex(rows: Row[]): Index {
  const communes = rows.map(([code, name, postalCodes, population, zone, department]) => ({
    code,
    name,
    postalCodes,
    population,
    zone,
    department,
  }));
  return {
    communes,
    norm: communes.map((c) => normalize(c.name)),
    byCode: new Map(communes.map((c) => [c.code, c])),
  };
}

/** Local search by name or postal code prefix (instant, offline). Homonyms ranked by population. */
export function search(index: Index, query: string, limit = 8): Commune[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const hits: { c: Commune; rank: number }[] = [];
  if (/^\d+$/.test(q)) {
    for (const c of index.communes) {
      if (c.code === q) hits.push({ c, rank: 0 });
      else if (c.postalCodes.some((p) => p.startsWith(q))) hits.push({ c, rank: 1 });
    }
  } else {
    const tokens = q.split(' ');
    index.communes.forEach((c, i) => {
      const words = index.norm[i]!.split(' ');
      if (!tokens.every((t) => words.some((w) => w.startsWith(t)))) return;
      hits.push({ c, rank: index.norm[i] === q ? 0 : index.norm[i]!.startsWith(q) ? 1 : 2 });
    });
  }
  return hits
    .sort((a, b) => a.rank - b.rank || b.c.population - a.c.population || a.c.code.localeCompare(b.c.code))
    .slice(0, limit)
    .map((h) => h.c);
}
