import { cents, D, toCents, type Cents } from '../engine/cents';
import type { AidSource } from './aid';
import costs from './data/financing_costs.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(costs);

export const GUARANTEE_KINDS = ['none', 'caution', 'ppd', 'hypotheque'] as const;
export type GuaranteeKind = (typeof GUARANTEE_KINDS)[number];

interface Params {
  guaranteeRatesPercent: Record<'caution' | 'ppd' | 'hypotheque', number>;
  applicationFeeAverageCents: number;
  applicationFeeAverageBasisCents: number;
  brokerFlatRangeCents: { min: number; max: number };
}

export interface GuaranteeEstimate {
  /** `null` = no rule in force on this date ("à confirmer"); 0 for "none". */
  ratePercent: number | null;
  confidence: 'official' | 'secondary' | 'unverified';
  sources: AidSource[];
}

/** Indicative guarantee rate (percent of the borrowed capital) in force on `date`. */
export function guaranteeEstimate(kind: GuaranteeKind, date: string): GuaranteeEstimate {
  if (kind === 'none') return { ratePercent: 0, confidence: 'official', sources: [] };
  const v = getRuleVersion(RULE, date);
  if (!v) return { ratePercent: null, confidence: 'unverified', sources: [] };
  const p = v.parameters as unknown as Params;
  return {
    ratePercent: p.guaranteeRatesPercent[kind],
    confidence: v.confidence,
    sources: v.sources.map(({ title, url }) => ({ title, url })),
  };
}

/** Guarantee amount for a borrowed capital, rounded half-up to the cent. */
export function guaranteeAmount(principal: Cents, ratePercent: number): Cents {
  return principal <= 0 ? cents(0) : toCents(new D(principal).mul(ratePercent).div(100));
}

export interface FinancingHints {
  applicationFeeAverageCents: Cents;
  applicationFeeAverageBasisCents: Cents;
  brokerFlatMinCents: Cents;
  brokerFlatMaxCents: Cents;
  confidence: 'official' | 'secondary' | 'unverified';
}

/** Market orders of magnitude shown next to the fee fields (never applied automatically). */
export function financingHints(date: string): FinancingHints | null {
  const v = getRuleVersion(RULE, date);
  if (!v) return null;
  const p = v.parameters as unknown as Params;
  return {
    applicationFeeAverageCents: cents(p.applicationFeeAverageCents),
    applicationFeeAverageBasisCents: cents(p.applicationFeeAverageBasisCents),
    brokerFlatMinCents: cents(p.brokerFlatRangeCents.min),
    brokerFlatMaxCents: cents(p.brokerFlatRangeCents.max),
    confidence: v.confidence,
  };
}
