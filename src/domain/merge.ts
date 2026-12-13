/**
 * Three-way merge by field (ADR-015, SPEC §7.5). `base` is the last version this device knew from the store, `mine`
 * the local edit, `theirs` the version now in the store. A simulation is flattened into leaf paths
 * (`bankDeferral.items.<id>.months`): what only one side changed is taken, what both changed identically is taken,
 * what both changed differently is a conflict for the user to settle. Arrays are leaves (a list of loans moves as a
 * whole), objects are merged key by key. Pure: no DOM, no storage.
 */
export type Path = string;
export type Json = unknown;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Canonical JSON (sorted keys): two values are equal when their canonical forms are. */
export function canon(v: Json): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isPlainObject(v)) {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'undefined';
}
export const same = (a: Json, b: Json) => canon(a) === canon(b);

/** Leaf paths and values. Empty objects are leaves too, so that they survive the round trip. */
export function flatten(value: Record<string, unknown>): Map<Path, Json> {
  const out = new Map<Path, Json>();
  const walk = (v: unknown, prefix: string) => {
    if (isPlainObject(v) && Object.keys(v).length > 0) {
      for (const [k, x] of Object.entries(v)) walk(x, prefix ? `${prefix}.${k}` : k);
    } else out.set(prefix, v);
  };
  for (const [k, x] of Object.entries(value)) walk(x, k);
  return out;
}

export function unflatten(leaves: Map<Path, Json>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [path, value] of leaves) {
    if (value === undefined) continue;
    const parts = path.split('.');
    let node = root;
    for (const part of parts.slice(0, -1)) {
      const next = node[part];
      if (isPlainObject(next)) node = next;
      else {
        const created: Record<string, unknown> = {};
        node[part] = created;
        node = created;
      }
    }
    node[parts[parts.length - 1]!] = value;
  }
  return root;
}

/** Paths whose value differs between `a` and `b` (present on one side only counts). */
export function changedPaths(a: Record<string, unknown>, b: Record<string, unknown>): Path[] {
  const fa = flatten(a);
  const fb = flatten(b);
  const out: Path[] = [];
  for (const p of new Set([...fa.keys(), ...fb.keys()])) if (!same(fa.get(p), fb.get(p))) out.push(p);
  return out.sort();
}

export interface Conflict {
  path: Path;
  base: Json;
  mine: Json;
  theirs: Json;
}

export interface Merge<T> {
  /** Everything settled automatically; conflicting paths hold `theirs` until the user chooses. */
  merged: T;
  conflicts: Conflict[];
  /** Paths the other side changed and that were taken (they were not touched here, or touched identically). */
  fromTheirs: Path[];
}

export function merge3<T extends Record<string, unknown>>(base: T, mine: T, theirs: T): Merge<T> {
  const fb = flatten(base);
  const fm = flatten(mine);
  const ft = flatten(theirs);
  const out = new Map<Path, Json>();
  const conflicts: Conflict[] = [];
  const fromTheirs: Path[] = [];
  const paths = [...new Set([...fb.keys(), ...fm.keys(), ...ft.keys()])].sort();
  for (const p of paths) {
    const b = fb.get(p);
    const m = fm.get(p);
    const t = ft.get(p);
    const mineSame = same(b, m);
    const theirsSame = same(b, t);
    if (mineSame) {
      out.set(p, t);
      if (!theirsSame) fromTheirs.push(p);
    } else if (theirsSame || same(m, t)) out.set(p, m);
    else {
      out.set(p, t);
      conflicts.push({ path: p, base: b, mine: m, theirs: t });
    }
  }
  return { merged: unflatten(out) as T, conflicts, fromTheirs };
}

/** `merge.merged` with each conflict settled: `mine` or `theirs` per path (anything missing keeps `theirs`). */
export function settle<T extends Record<string, unknown>>(
  merge: Merge<T>,
  choices: Record<Path, 'mine' | 'theirs'>,
): T {
  const leaves = flatten(merge.merged);
  for (const c of merge.conflicts) if (choices[c.path] === 'mine') leaves.set(c.path, c.mine);
  return unflatten(leaves) as T;
}
