import { amortize } from '../engine/amortization';
import { cents, type Cents } from '../engine/cents';
import type { AidResult, Line } from './aid';
import works from './data/al_pret_travaux.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(works);

export interface ActionLogementWorksInput {
  usage: 'primary' | 'secondary' | 'rental';
  /** Employee of a private non-agricultural company with 10+ employees (or pre-retiree). */
  privateEmployer10Plus?: boolean;
  /** Works of an eligible kind (energy performance, improvement, accessibility, upkeep; not an extension). */
  eligibleWorks?: boolean;
  /** Cost of the works, including fees and diagnostics. */
  worksCents: Cents;
  /** Chosen duration in years (default: the maximum). */
  years?: number;
  date: string;
}

interface Params {
  maxAmountCents: number;
  annualRatePercent: number;
  maxYears: number;
}

export function evaluateActionLogementWorks(i: ActionLogementWorksInput): AidResult {
  const v = getRuleVersion(RULE, i.date);
  const base = {
    id: 'al_pret_travaux',
    amount: null,
    sources: v?.sources.map(({ title, url }) => ({ title, url })) ?? [],
    confidence: (v?.confidence ?? 'unverified') as AidResult['confidence'],
    paidAt: 'after_works' as const,
  };
  if (!v)
    return {
      ...base,
      eligible: null,
      steps: [],
      reasons: [{ code: 'alw.rule_not_in_force', params: { date: i.date } }],
    };
  const p = v.parameters as unknown as Params;
  const no: Line[] = [];
  const unknown: Line[] = [];

  if (i.usage !== 'primary') no.push({ code: 'alw.usage' });
  if (i.privateEmployer10Plus === false) no.push({ code: 'alw.employer' });
  if (i.privateEmployer10Plus === undefined) unknown.push({ code: 'alw.need_employer' });
  // Without works there is nothing to finance: not applicable, not "to check".
  if (i.worksCents <= 0) no.push({ code: 'alw.no_works' });
  else if (i.eligibleWorks === false) no.push({ code: 'alw.works_kind' });
  else if (i.eligibleWorks === undefined) unknown.push({ code: 'alw.need_works_kind' });

  const years = Math.min(Math.max(1, Math.round(i.years ?? p.maxYears)), p.maxYears);
  const steps: Line[] = [];
  let amount: Cents | null = null;
  if (i.worksCents > 0) {
    amount = cents(Math.min(i.worksCents, p.maxAmountCents));
    const monthly = amortize({
      principal: amount,
      months: years * 12,
      annualRatePercent: p.annualRatePercent,
    }).monthlyPayment;
    steps.push({
      code: 'alw.step_amount',
      params: { works: i.worksCents / 100, ceiling: p.maxAmountCents / 100, amount: amount / 100 },
    });
    steps.push({
      code: 'alw.step_loan',
      params: { rate: p.annualRatePercent, years, monthly: monthly / 100 },
    });
  }
  steps.push({ code: 'alw.step_after_works' });

  if (no.length) return { ...base, eligible: false, amount: cents(0), reasons: no, steps };
  if (unknown.length || amount === null) return { ...base, eligible: null, reasons: unknown, steps };
  return {
    ...base,
    eligible: true,
    amount,
    reasons: [],
    steps,
    repaidAfterWorks: { years, annualRatePercent: p.annualRatePercent },
  };
}
