import type { SimulationInput } from '../domain/simulation';
import type { Computation, DurationRow } from '../engine/compute';
import { compareRows } from '../engine/ratios';

/**
 * The comparison row shown as "the" monthly payment on cards and in the editor summary: the middle duration, unless it
 * breaks a limit (debt ratio, maximum term), in which case the most advisable duration is shown instead.
 */
export function headlineRow(rows: readonly DurationRow[]): DurationRow | undefined {
  const middle = rows[Math.floor((rows.length - 1) / 2)];
  if (middle === undefined || (middle.alerts ?? []).length === 0) return middle;
  return [...rows].sort(compareRows)[0];
}

/**
 * The aids are always chosen by the engine, per compared duration (ADR-025): a list saved by an older version is
 * ignored.
 */
export function autoInput(data: SimulationInput): SimulationInput {
  if (data.selectedAids === undefined) return data;
  const copy = { ...data };
  delete copy.selectedAids;
  return copy;
}

/** Typed loans and aids (the contribution is shown on its own). */
export function resourcesTotal(c: Computation): number {
  return c.plan.fixedResources;
}
