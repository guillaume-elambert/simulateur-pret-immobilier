import { z } from 'zod';

/**
 * Persisted simulation = INPUTS ONLY (ADR-016). `.strict()` rejects any derived field
 * (zone, aid amounts, monthly payments...). Results live in a separate, never-persisted type.
 */
export const DATA_VERSION = 1;

const cents = z.number().int().nonnegative();

export const LoanInputSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(['bank', 'ptz', 'action_logement', 'eco_ptz', 'pel', 'other']),
    /** `fixed`: amount typed by the user; `remaining`: rule "= remaining to finance" (no stored value). */
    /**
     * `fixed`: amount typed; `share`: a percentage of the amount left to borrow; `remaining`: what is left once the
     * fixed and share loans are set (several such loans are split to approach the desired monthly payment).
     */
    amountMode: z.enum(['fixed', 'remaining', 'share']),
    amountCents: cents.optional(),
    /** Percentage of the amount left to borrow, for `share` loans. */
    sharePercent: z.number().min(0).max(100).optional(),
    years: z.number().int().min(1).max(40),
    annualRatePercent: z.number().min(0).max(30),
    insuranceRatePercent: z.number().min(0).max(5).optional(),
    /** Optional deferral (partial: interest only; total: interest capitalised). */
    deferral: z
      .object({ kind: z.enum(['partial', 'total']), months: z.number().int().min(1).max(360) })
      .strict()
      .optional(),
  })
  .strict();

/** Desired monthly payment of the whole project: a debt ratio (percent of net income) or an amount, never both. */
export const TargetMonthlySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ratio'), percent: z.number().min(1).max(100) }).strict(),
  z.object({ kind: z.literal('euros'), cents: z.number().int().positive() }).strict(),
]);
export type TargetMonthly = z.infer<typeof TargetMonthlySchema>;

export const SimulationInputSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1),
    notes: z.string().optional(),
    usage: z.enum(['primary', 'secondary', 'rental']),
    /** Only the INSEE code is stored; name, zone, department are recomputed on open. */
    communeInsee: z
      .string()
      .regex(/^[0-9][0-9AB][0-9]{3}$/)
      .optional(),
    /** Explicit manual override, displayed next to the official zone. */
    zoneOverride: z.enum(['A_bis', 'A', 'B1', 'B2', 'C']).optional(),
    propertyType: z.enum(['house', 'apartment']),
    acquisition: z.enum(['existing', 'new', 'build']),
    priceCents: cents,
    worksCents: cents.default(0),
    contributionCents: cents.default(0),
    loans: z.array(LoanInputSchema).default([]),
    /** Household inputs used for the debt ratio (monthly, net). Common/inherited household comes later (M4). */
    netMonthlyIncomeCents: cents.optional(),
    existingMonthlyDebtCents: cents.optional(),
    otherMonthlyChargesCents: cents.optional(),
    firstTimeBuyer: z.boolean().optional(),
    /** Action Logement conditions: employee of a private non-agricultural company with 10+ employees. */
    privateEmployer10Plus: z.boolean().optional(),
    /** Not an owner of a main home for the last 10 years (Action Logement). */
    noPropertyLast10Years: z.boolean().optional(),
    /** Eco-PTZ: kind of works financed, their cost, and the conditions the user declares. */
    ecoWorksCategory: z.enum(['windows', 'single', 'two', 'three_plus', 'global', 'anc']).optional(),
    ecoWorksCents: cents.optional(),
    dwellingOver2Years: z.boolean().optional(),
    rgeContractors: z.boolean().optional(),
    ecoGlobalConditionsMet: z.boolean().optional(),
    /** Financing costs: guarantee kind (indicative rate) or a manual amount, application and brokerage fees. */
    guaranteeKind: z.enum(['none', 'caution', 'ppd', 'hypotheque']).optional(),
    guaranteeOverrideCents: cents.optional(),
    applicationFeeCents: cents.optional(),
    brokerFeeCents: cents.optional(),
    /** PEL loan: plan opening date, acquired loan rights (from the bank statement), chosen duration, plan at term. */
    pelOpenedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    pelRightsCents: cents.optional(),
    pelYears: z.number().int().min(1).max(30).optional(),
    /** Pick the PEL loan duration automatically (the one that gives the best plan) instead of `pelYears`. */
    pelYearsAuto: z.boolean().optional(),
    /** Action Logement loan duration in years (the maximum when absent). */
    alYears: z.number().int().min(1).max(40).optional(),
    /** Pick the Action Logement loan duration automatically (the one that gives the best plan). */
    alYearsAuto: z.boolean().optional(),
    pelPlanTermReached: z.boolean().optional(),
    /** Action Logement works loan: works of an eligible kind, chosen duration. */
    alWorksEligible: z.boolean().optional(),
    alWorksYears: z.number().int().min(1).max(10).optional(),
    /** MaPrimeRénov' (large-scale renovation) inputs. */
    referenceIncomeN1Cents: cents.optional(),
    dwellingOver15Years: z.boolean().optional(),
    dpeBeforeWorks: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']).optional(),
    insulationPosts: z.number().int().min(0).max(4).optional(),
    fossilHeatingAfterWorks: z.boolean().optional(),
    mprWorksHtCents: cents.optional(),
    /** Number of people who will live in the home (PTZ ceilings, family coefficient). */
    occupants: z.number().int().min(1).max(12).optional(),
    /** Sum of the RFR (year N-2) of every occupant. */
    referenceIncomeCents: cents.optional(),
    dpeAfterWorks: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']).optional(),
    /** Aids the user chose to include in the financing plan (a choice, not a result). */
    /** Undefined = automatic (all applicable aids). An explicit list is the user's override on the results page. */
    selectedAids: z.array(z.string()).optional(),
    /** Desired monthly payment: with several "remaining" loans the amounts are split to approach it. */
    targetMonthly: TargetMonthlySchema.optional(),
    /** Repay the amount-to-borrow bank loans faster while a fixed loan (PTZ...) is deferred, to stay at the payment limit. */
    smoothDeferral: z.boolean().optional(),
    /** Tolerance (percent, 0 to 3) on the payment limits for plans with a deferred loan when smoothing is off. */
    tolerancePercent: z.number().min(0).max(3).optional(),
    /**
     * The loans start before the user lives in the new home (ADR-027/028), per project, not a common value: the current
     * charges (rent...) are paid next to the payments during `delayMonths`, and `countCharges` (default true) puts them
     * under the debt-ratio limit. The deferral of the standard loans (`kind` + `months`: partial = interest and
     * insurance only, total = insurance only, interest capitalised) is chosen automatically when they are absent.
     */
    bankDeferral: z
      .object({
        /** false: the feature is switched off; every other value below is kept for when it is switched back on. */
        enabled: z.boolean().optional(),
        delayMonths: z.number().int().min(1).max(36).optional(),
        currentChargesCents: z.number().int().nonnegative().optional(),
        countCharges: z.boolean().optional(),
        kind: z.enum(['partial', 'total']).optional(),
        months: z.number().int().min(1).max(36).optional(),
        /**
         * Fine tuning per financing item (ADR-030), keyed by the id of a typed bank loan or of an aid loan
         * (`aid:al_pret_accession`): `none` forbids any deferral, `partial` / `total` sets it. Beats the loan's own
         * deferral and the project one; the deferral the rules impose (PTZ) cannot be overridden.
         */
        items: z
          .record(
            z.string(),
            z
              .object({
                kind: z.enum(['none', 'partial', 'total']),
                months: z.number().int().min(1).max(36).optional(),
              })
              .strict(),
          )
          .optional(),
      })
      .strict()
      .optional(),
    /** Durations (years) compared in the results table. */
    comparedYears: z.array(z.number().int().min(1).max(40)).optional(),
    /** Optional pinned reference date; otherwise "today" at each opening. */
    referenceDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();

export type SimulationInput = z.infer<typeof SimulationInputSchema>;

/** The bank-deferral settings in force: none when the feature is switched off (its values are kept in the file). */
export const activeBankDeferral = (sim: Pick<SimulationInput, 'bankDeferral'>) =>
  sim.bankDeferral?.enabled === false ? undefined : sim.bankDeferral;

export interface StoredSimulation {
  id: string;
  rev: number;
  dataVersion: number;
  updatedAt: string;
  deletedAt: string | null;
  data: SimulationInput;
}

/**
 * Compared loan terms. 27 years is the longest term the HCSF allows (with a deferred entry into the home), so it is the
 * default last column; "custom" is any other term the user types.
 */
export const PRESET_YEARS: readonly number[] = [10, 15, 20, 25];
export const DEFAULT_COMPARED_YEARS: readonly number[] = [...PRESET_YEARS, 27];
export const DEFAULT_CUSTOM_YEAR = 27;
export const MAX_YEAR = 40;
/** The term that is not one of the presets, if any. */
export const customYearOf = (years: readonly number[]): number | undefined =>
  years.find((y) => !PRESET_YEARS.includes(y));
/** The presets of `years` plus `custom` (null: none), sorted. */
export const withCustomYear = (years: readonly number[], custom: number | null): number[] =>
  [...years.filter((y) => PRESET_YEARS.includes(y)), ...(custom === null ? [] : [custom])].sort(
    (a, b) => a - b,
  );
