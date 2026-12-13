import { DATA_VERSION, SimulationInputSchema, type SimulationInput } from '../domain/simulation';

/**
 * Portable JSON export/import (SPEC §9, ADR-005, ADR-016). A file holds INPUTS ONLY: it is the way to freeze a
 * simulation, never a place for derived values. On import, unknown top-level fields (e.g. a computed amount a tool
 * added) are ignored, the `dataVersion` upcasters run, and every simulation is validated by the strict schema.
 * Pure: no DOM, no storage.
 */
export const EXPORT_FORMAT = 'simulateur-pret-immobilier';

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  dataVersion: number;
  exportedAt: string;
  simulations: SimulationInput[];
}

export function buildExport(simulations: readonly SimulationInput[], exportedAt: string): ExportFile {
  return {
    format: EXPORT_FORMAT,
    dataVersion: DATA_VERSION,
    exportedAt,
    simulations: simulations.map((s) => SimulationInputSchema.parse(s)),
  };
}

export const serializeExport = (file: ExportFile): string => `${JSON.stringify(file, null, 2)}\n`;

/** Upcasters, one per version step (`UPCASTERS[n]` turns a version-n simulation into version n+1). None yet. */
const UPCASTERS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

export function upcast(raw: Record<string, unknown>, from: number): Record<string, unknown> {
  let cur = raw;
  for (let v = from; v < DATA_VERSION; v++) cur = UPCASTERS[v]?.(cur) ?? cur;
  return cur;
}

export interface ImportIssue {
  /** Position in the file (0-based). */
  index: number;
  name?: string;
  /** Short reason, never a value from the file. */
  reason: 'not_an_object' | 'invalid';
  /** Paths of the invalid fields (e.g. `loans.0.years`). */
  paths: string[];
}

export type ParsedImport =
  | { ok: true; simulations: SimulationInput[]; issues: ImportIssue[] }
  | { ok: false; error: 'invalid_json' | 'not_an_export' | 'too_recent' };

const KNOWN_KEYS = new Set(Object.keys(SimulationInputSchema.shape));

export function parseImport(text: string): ParsedImport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (typeof json !== 'object' || json === null) return { ok: false, error: 'not_an_export' };
  const file = json as Record<string, unknown>;
  if (file.format !== EXPORT_FORMAT || !Array.isArray(file.simulations)) {
    return { ok: false, error: 'not_an_export' };
  }
  const version = typeof file.dataVersion === 'number' ? file.dataVersion : 1;
  if (!Number.isInteger(version) || version < 1) return { ok: false, error: 'not_an_export' };
  if (version > DATA_VERSION) return { ok: false, error: 'too_recent' };

  const simulations: SimulationInput[] = [];
  const issues: ImportIssue[] = [];
  file.simulations.forEach((raw: unknown, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push({ index, reason: 'not_an_object', paths: [] });
      return;
    }
    const upgraded = upcast(raw as Record<string, unknown>, version);
    const inputsOnly = Object.fromEntries(Object.entries(upgraded).filter(([k]) => KNOWN_KEYS.has(k)));
    const r = SimulationInputSchema.safeParse(inputsOnly);
    if (r.success) simulations.push(r.data);
    else {
      const name = typeof upgraded.name === 'string' ? upgraded.name : undefined;
      issues.push({
        index,
        ...(name === undefined ? {} : { name }),
        reason: 'invalid',
        paths: [...new Set(r.error.issues.map((i) => i.path.join('.') || '(root)'))],
      });
    }
  });
  return { ok: true, simulations, issues };
}

/** A copy of `sim` under new ids: the simulation's and its loans' (the per-loan deferral settings follow). */
export function cloneWithNewIds(sim: SimulationInput, newId: () => string, name: string): SimulationInput {
  const loanIds = new Map(sim.loans.map((l) => [l.id, newId()]));
  const items = sim.bankDeferral?.items;
  return {
    ...sim,
    id: newId(),
    name,
    loans: sim.loans.map((l) => ({ ...l, id: loanIds.get(l.id) ?? l.id })),
    ...(sim.bankDeferral && items
      ? {
          bankDeferral: {
            ...sim.bankDeferral,
            items: Object.fromEntries(Object.entries(items).map(([k, v]) => [loanIds.get(k) ?? k, v])),
          },
        }
      : {}),
  };
}

export interface ImportPlan {
  /** Simulations to create (same id when it is new, fresh ids when it collides with different content). */
  create: SimulationInput[];
  /** Already present with exactly the same content. */
  skipped: number;
  /** Created under new ids because the id exists with different content. */
  copies: number;
}

const sameContent = (a: SimulationInput, b: SimulationInput) =>
  JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object' && v !== null) {
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, canon(x)]),
    );
  }
  return v;
}

/**
 * Duplicate detection by UUID. `existing` holds the simulations already stored, trash included (an id in the trash is
 * not free). An id seen twice in the file is handled like an id already stored.
 */
export function planImport(
  incoming: readonly SimulationInput[],
  existing: ReadonlyMap<string, SimulationInput>,
  newId: () => string,
  copySuffix: string,
): ImportPlan {
  const known = new Map(existing);
  const plan: ImportPlan = { create: [], skipped: 0, copies: 0 };
  for (const sim of incoming) {
    const cur = known.get(sim.id);
    if (!cur) {
      plan.create.push(sim);
      known.set(sim.id, sim);
    } else if (sameContent(cur, sim)) plan.skipped += 1;
    else {
      const copy = cloneWithNewIds(sim, newId, `${sim.name} ${copySuffix}`);
      plan.create.push(copy);
      known.set(copy.id, copy);
      plan.copies += 1;
    }
  }
  return plan;
}
