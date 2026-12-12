import type { SimulationInput } from '../domain/simulation';
import { computeSimulation, type Computation, type DurationRow } from '../engine/compute';
import { rankRows } from '../engine/ratios';
import type { Index } from '../geo/search';

/**
 * The comparison row shown as "the" monthly payment on cards and in the editor summary: the middle duration, unless it
 * breaks a limit (debt ratio, maximum term), in which case the most advisable duration is shown instead.
 */
export function headlineRow(rows: readonly DurationRow[]): DurationRow | undefined {
  const middle = rows[Math.floor((rows.length - 1) / 2)];
  if (middle === undefined || (middle.alerts ?? []).length === 0) return middle;
  return rankRows(rows)[0];
}

/** Everything is recomputed from the inputs with today's date at each render (ADR-016). */
export function computeFor(data: SimulationInput, index: Index | undefined, today = new Date()): Computation {
  const iso = today.toISOString().slice(0, 10);
  const commune = data.communeInsee ? index?.byCode.get(data.communeInsee) : undefined;
  return computeSimulation(data, iso, { zone: commune?.zone ?? null });
}

/** Typed loans and aids (the contribution is shown on its own). */
export function resourcesTotal(c: Computation): number {
  return c.plan.fixedResources;
}
