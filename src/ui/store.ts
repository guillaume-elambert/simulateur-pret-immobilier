import { useCallback, useEffect, useRef, useState } from 'react';
import { applyDefaults, type SharedDefaults, type StoredDefaults } from '../domain/defaults';
import { DEFAULT_COMPARED_YEARS, type SimulationInput, type StoredSimulation } from '../domain/simulation';
import { createAdapter, loadConnection } from '../storage/connection';
import { cloneWithNewIds, planImport, type ImportPlan } from '../exports/portable';
import type { StorageAdapter } from '../storage/adapter';

// Persistence goes through StorageAdapter only (CLAUDE.md rule 7). Database name is prefixed because the origin is shared.
// The store is chosen at start-up from the connection saved in this browser (none: local). Changing it reloads the app.
export const connection = loadConnection();
export const adapter: StorageAdapter = createAdapter(connection);

export function newSimulation(name: string): SimulationInput {
  return {
    id: crypto.randomUUID(),
    name,
    usage: 'primary',
    propertyType: 'apartment',
    acquisition: 'existing',
    priceCents: 0,
    worksCents: 0,
    contributionCents: 0,
    loans: [],
    comparedYears: [...DEFAULT_COMPARED_YEARS],
  };
}

export function useSimulations() {
  const [items, setItems] = useState<StoredSimulation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(
    () =>
      void adapter.list().then(
        (l) => {
          setFailed(false);
          setItems(l);
        },
        () => {
          setFailed(true);
          setItems((cur) => cur ?? []);
        },
      ),
    [],
  );
  useEffect(reload, [reload]);
  /** `failed`: the store could not be read (hosted base unreachable); `items` then holds what was last read. */
  return { items, reload, failed };
}

/** A new simulation starts from the common values, when the user has set some (ADR-018). */
export async function createSimulation(name: string): Promise<string> {
  const stored = await adapter.getDefaults();
  const blank = newSimulation(name);
  const sim = stored ? applyDefaults(blank, stored.data, () => crypto.randomUUID()) : blank;
  await adapter.putIfRev(sim.id, 0, sim, new Date().toISOString());
  return sim.id;
}
export async function duplicateSimulation(s: StoredSimulation, copySuffix: string): Promise<void> {
  const data = cloneWithNewIds(s.data, () => crypto.randomUUID(), `${s.data.name} ${copySuffix}`);
  await adapter.putIfRev(data.id, 0, data, new Date().toISOString());
}

/** Writes an import (ADR-005): ids found in storage, trash included, are compared by content (duplicates are skipped). */
export async function importSimulations(
  incoming: readonly SimulationInput[],
  copySuffix: string,
): Promise<ImportPlan> {
  const existing = new Map<string, SimulationInput>();
  for (const sim of incoming) {
    const cur = await adapter.get(sim.id);
    if (cur) existing.set(sim.id, cur.data);
  }
  const plan = planImport(incoming, existing, () => crypto.randomUUID(), copySuffix);
  const now = new Date().toISOString();
  for (const sim of plan.create) await adapter.putIfRev(sim.id, 0, sim, now);
  return plan;
}

/** Common values: read once, saved with a short delay after each change (compare-and-swap on the revision). */
export function useDefaults() {
  const [stored, setStored] = useState<StoredDefaults | null | undefined>(undefined);
  const rev = useRef(0);
  const timer = useRef(0);
  useEffect(() => {
    void adapter.getDefaults().then((d) => {
      rev.current = d?.rev ?? 0;
      setStored(d);
    });
  }, []);
  const save = useCallback((next: SharedDefaults) => {
    setStored((cur) => ({ rev: cur?.rev ?? 0, updatedAt: new Date().toISOString(), data: next }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void adapter.putDefaultsIfRev(rev.current, next, new Date().toISOString()).then((r) => {
        if (r.ok) rev.current = r.rev;
        else if (r.current) rev.current = r.current.rev; // another tab wrote first: the next change goes on top
      });
    }, 400);
  }, []);
  return { defaults: stored === undefined ? undefined : (stored?.data ?? {}), save };
}
