import { useCallback, useEffect, useState } from 'react';
import type { SimulationInput, StoredSimulation } from '../domain/simulation';
import { LocalAdapter } from '../storage/local';
import type { StorageAdapter } from '../storage/adapter';

// Persistence goes through StorageAdapter only (CLAUDE.md rule 7). Database name is prefixed because the origin is shared.
export const adapter: StorageAdapter = new LocalAdapter('simulateur-pret-immobilier');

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
    comparedYears: [10, 15, 20, 25, 30],
  };
}

export function useSimulations() {
  const [items, setItems] = useState<StoredSimulation[] | null>(null);
  const reload = useCallback(() => void adapter.list().then(setItems), []);
  useEffect(reload, [reload]);
  return { items, reload };
}

export async function createSimulation(name: string): Promise<string> {
  const sim = newSimulation(name);
  await adapter.putIfRev(sim.id, 0, sim, new Date().toISOString());
  return sim.id;
}
export async function duplicateSimulation(s: StoredSimulation, copySuffix: string): Promise<void> {
  const id = crypto.randomUUID();
  const data = {
    ...s.data,
    id,
    name: `${s.data.name} ${copySuffix}`,
    loans: s.data.loans.map((l) => ({ ...l, id: crypto.randomUUID() })),
  };
  await adapter.putIfRev(id, 0, data, new Date().toISOString());
}
