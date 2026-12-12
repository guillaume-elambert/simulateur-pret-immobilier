import { z } from 'zod';
import { LoanInputSchema, SimulationInputSchema, type SimulationInput } from './simulation';

/**
 * Common values (ADR-018): household, financing costs, PEL, negotiated loans and desired monthly payment and tolerance on the payment limits.
 * They are copied into a new simulation and can be re-applied on demand ("realign"). Inputs only, like a simulation.
 */
export const DEFAULT_KEYS = [
  'netMonthlyIncomeCents',
  'existingMonthlyDebtCents',
  'otherMonthlyChargesCents',
  'occupants',
  'referenceIncomeCents',
  'referenceIncomeN1Cents',
  'firstTimeBuyer',
  'noPropertyLast10Years',
  'privateEmployer10Plus',
  'contributionCents',
  'brokerFeeCents',
  'applicationFeeCents',
  'guaranteeKind',
  'pelOpenedOn',
  'pelRightsCents',
  'pelYears',
  'pelPlanTermReached',
  'loans',
  'targetMonthly',
  'tolerancePercent',
  'comparedYears',
] as const satisfies readonly (keyof SimulationInput)[];

export const SharedDefaultsSchema = SimulationInputSchema.pick(
  Object.fromEntries(DEFAULT_KEYS.map((k) => [k, true])) as Record<(typeof DEFAULT_KEYS)[number], true>,
)
  .partial()
  // The simulation schema fills defaults for these two; a common set must keep "not set" distinct from 0 / empty.
  .extend({
    contributionCents: z.number().int().nonnegative().optional(),
    loans: z.array(LoanInputSchema).optional(),
  })
  .strict();
export type SharedDefaults = z.infer<typeof SharedDefaultsSchema>;

export interface StoredDefaults {
  rev: number;
  updatedAt: string;
  data: SharedDefaults;
}

/**
 * Copies every common value that is set onto `sim` (loans get new ids). Values that are not set in the common
 * set leave the simulation untouched. Used when a simulation is created and by the "realign" button.
 */
export function applyDefaults(sim: SimulationInput, d: SharedDefaults, newId: () => string): SimulationInput {
  const next: Record<string, unknown> = { ...sim };
  for (const k of DEFAULT_KEYS) {
    const v = d[k];
    if (v === undefined) continue;
    next[k] = k === 'loans' ? (v as SimulationInput['loans']).map((l) => ({ ...l, id: newId() })) : v;
  }
  return next as unknown as SimulationInput;
}

const strip = (loans: SimulationInput['loans'] | undefined) =>
  (loans ?? []).map((l) => {
    const copy: Partial<typeof l> = { ...l };
    delete copy.id;
    return copy;
  });

/** True when every common value that is set is already what the simulation holds (loan ids ignored). */
export function matchesDefaults(sim: SimulationInput, d: SharedDefaults): boolean {
  return DEFAULT_KEYS.every((k) => {
    const v = d[k];
    if (v === undefined) return true;
    if (k === 'loans')
      return JSON.stringify(strip(v as SimulationInput['loans'])) === JSON.stringify(strip(sim.loans));
    return JSON.stringify(v) === JSON.stringify(sim[k]);
  });
}
