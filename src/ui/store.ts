import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { applyDefaults, type SharedDefaults, type StoredDefaults } from '../domain/defaults';
import { DEFAULT_COMPARED_YEARS, type SimulationInput, type StoredSimulation } from '../domain/simulation';
import { CachedAdapter } from '../storage/cached';
import { createAdapter, loadConnection } from '../storage/connection';
import { Mirror, mirrorName } from '../storage/mirror';
import { PocketBaseAdapter } from '../storage/pocketbase/adapter';
import { cloneWithNewIds, planImport, type ImportPlan } from '../exports/portable';
import type { ChangeEvent, StorageAdapter } from '../storage/adapter';

// Persistence goes through StorageAdapter only (CLAUDE.md rule 7). Database name is prefixed because the origin is shared.
// The store is chosen at start-up from the connection saved in this browser (none: local). Changing it reloads the app.
export const connection = loadConnection();
const raw = createAdapter(connection);
/** This device's copy of the hosted database (to read offline) and the edits not sent yet. */
export const drafts: Mirror | null = connection ? new Mirror(mirrorName(connection.url)) : null;
export const adapter: StorageAdapter =
  drafts && raw instanceof PocketBaseAdapter ? new CachedAdapter(raw, drafts, () => raw.ping()) : raw;

/** True while the hosted database cannot be reached: reads come from this device's copy, writes wait. */
export function useOffline(): boolean {
  return useSyncExternalStore(
    (l) => (adapter instanceof CachedAdapter ? adapter.onStatus(l) : () => undefined),
    () => adapter instanceof CachedAdapter && adapter.isOffline,
  );
}

// One feed of store changes for the whole page, started with the first listener and stopped with the last.
const listeners = new Set<(e: ChangeEvent) => void>();
let stopFeed: (() => void) | null = null;
export function onStoreChange(fn: (e: ChangeEvent) => void): () => void {
  listeners.add(fn);
  if (!stopFeed && adapter.subscribe) {
    stopFeed = adapter.subscribe((e) => {
      for (const l of listeners) l(e);
    });
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      stopFeed?.();
      stopFeed = null;
    }
  };
}

/** Runs `handler` for each change of the store (other tabs, other devices) while the component is mounted. */
export function useStoreChanges(handler: (e: ChangeEvent) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => onStoreChange((e) => latest.current(e)), []);
}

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
  // Another device added, changed or removed a simulation: the list follows (changes arrive in bursts: one reload).
  const timer = useRef(0);
  useStoreChanges((e) => {
    if (e.id === 'defaults') return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(reload, 150);
  });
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
  // The common values changed elsewhere: take them, unless this device has a save in flight.
  useStoreChanges((e) => {
    if (e.id !== 'defaults' && e.id !== '*') return;
    if (e.id === 'defaults' && e.rev > 0 && e.rev <= rev.current) return;
    if (timer.current) return;
    void adapter.getDefaults().then((d) => {
      if (d && d.rev > rev.current) {
        rev.current = d.rev;
        setStored(d);
      }
    });
  });
  const save = useCallback((next: SharedDefaults) => {
    setStored((cur) => ({ rev: cur?.rev ?? 0, updatedAt: new Date().toISOString(), data: next }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      void adapter.putDefaultsIfRev(rev.current, next, new Date().toISOString()).then((r) => {
        if (r.ok) rev.current = r.rev;
        else if (r.current) rev.current = r.current.rev; // another tab wrote first: the next change goes on top
      });
    }, 400);
  }, []);
  return { defaults: stored === undefined ? undefined : (stored?.data ?? {}), save };
}
