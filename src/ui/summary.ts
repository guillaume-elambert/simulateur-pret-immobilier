import type { SimulationInput } from '../domain/simulation';
import { computeSimulation, type Computation, type DurationRow } from '../engine/compute';
import type { Index } from '../geo/search';

/** The comparison row shown as "the" monthly payment on cards and in the editor summary: the middle duration. */
export function headlineRow(rows: readonly DurationRow[]): DurationRow | undefined {
  return rows[Math.floor((rows.length - 1) / 2)];
}

/** Everything is recomputed from the inputs with today's date at each render (ADR-016). */
export function computeFor(data: SimulationInput, index: Index | undefined, today = new Date()): Computation {
  const iso = today.toISOString().slice(0, 10);
  const commune = data.communeInsee ? index?.byCode.get(data.communeInsee) : undefined;
  return computeSimulation(data, iso, { zone: commune?.zone ?? null });
}

/** Contribution + fixed loans and aids: everything except the borrowed remainder. */
export function resourcesTotal(c: Computation): number {
  return c.plan.financingNeed + c.plan.surplus - c.plan.remainingToFinance;
}
