import { cents, D, toCents, type Cents } from '../engine/cents';
import type { Zone } from '../geo/search';
import type { AidResult, Line } from './aid';
import al from './data/al_pret_accession.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(al);

export interface ActionLogementInput {
  /** Loan duration in years (free up to the maximum of the rule); the maximum when absent. */
  years?: number;
  usage: 'primary' | 'secondary' | 'rental';
  acquisition: 'existing' | 'new' | 'build';
  zone: Zone | null;
  occupants?: number;
  /** Sum of the RFR (year N-2) of the household. */
  referenceIncomeCents?: Cents;
  firstTimeBuyer?: boolean;
  /** Not an owner (nor BRS rights holder) of a main home for 10 years. */
  noPropertyLast10Years?: boolean;
  /** Employee of a private non-agricultural company with 10+ employees (or pre-retiree). */
  privateEmployer10Plus?: boolean;
  /** Project cost (acquisition + works + fees), as computed. */
  totalCostCents: Cents;
  /** Other loans and aids financing the same operation (personal contribution excluded). */
  otherSupportCents: Cents;
  date: string;
}

interface Params {
  maxAmountCents: number;
  maxCostSharePercent: number;
  ratePercent: string;
  maxYears: number;
  acquisitions: string[];
  ceilingsCents: Record<string, number[]>;
  extraPersonCents: Record<string, number>;
  optionalDeferral?: boolean;
}

export function evaluateActionLogementAccession(i: ActionLogementInput): AidResult {
  const v = getRuleVersion(RULE, i.date);
  const base = {
    id: 'al_pret_accession',
    amount: null,
    sources: v?.sources.map(({ title, url }) => ({ title, url })) ?? [],
    confidence: (v?.confidence ?? 'unverified') as AidResult['confidence'],
    paidAt: 'closing' as const,
  };
  if (!v)
    return {
      ...base,
      eligible: null,
      steps: [],
      reasons: [{ code: 'al.rule_not_in_force', params: { date: i.date } }],
    };
  const p = v.parameters as unknown as Params;
  const no: Line[] = [];
  const unknown: Line[] = [];

  if (i.usage !== 'primary') no.push({ code: 'al.usage' });
  if (!p.acquisitions.includes(i.acquisition)) no.push({ code: 'al.acquisition' });
  if (i.privateEmployer10Plus === false) no.push({ code: 'al.employer' });
  if (i.privateEmployer10Plus === undefined) unknown.push({ code: 'al.need_employer' });
  if (i.firstTimeBuyer === false || i.noPropertyLast10Years === false) no.push({ code: 'al.first_time' });
  if (i.firstTimeBuyer === undefined || i.noPropertyLast10Years === undefined)
    unknown.push({ code: 'al.need_first_time' });
  if (i.zone === null) unknown.push({ code: 'al.need_zone' });
  if (!i.occupants || i.occupants < 1) unknown.push({ code: 'al.need_occupants' });
  if (i.referenceIncomeCents === undefined) unknown.push({ code: 'al.need_income' });

  const steps: Line[] = [];
  if (i.zone !== null && i.occupants && i.occupants >= 1 && i.referenceIncomeCents !== undefined) {
    const key = i.zone === 'B2' || i.zone === 'C' ? 'B2_C' : i.zone;
    const table = p.ceilingsCents[key]!;
    const ceiling =
      i.occupants <= table.length
        ? table[i.occupants - 1]!
        : table[table.length - 1]! + (i.occupants - table.length) * p.extraPersonCents[key]!;
    steps.push({
      code: 'al.step_ceiling',
      params: { rfr: i.referenceIncomeCents / 100, ceiling: ceiling / 100 },
    });
    if (i.referenceIncomeCents > ceiling) no.push({ code: 'al.income_above' });
  }
  steps.push({ code: 'al.step_envelope' });

  if (no.length) return { ...base, eligible: false, amount: cents(0), reasons: no, steps };
  if (unknown.length) return { ...base, eligible: null, reasons: unknown, steps };

  const share = toCents(new D(i.totalCostCents).mul(p.maxCostSharePercent).div(100));
  const remaining = Math.max(0, i.totalCostCents - i.otherSupportCents);
  const amount = cents(Math.max(0, Math.min(p.maxAmountCents, share, remaining)));
  steps.push({
    code: 'al.step_amount',
    params: {
      cap: p.maxAmountCents / 100,
      share: share / 100,
      remaining: remaining / 100,
      amount: amount / 100,
    },
  });
  const years = Math.min(p.maxYears, Math.max(1, Math.round(i.years ?? p.maxYears)));
  steps.push({ code: 'al.step_loan', params: { rate: p.ratePercent, years } });
  if (p.optionalDeferral) steps.push({ code: 'al.step_deferral' });
  return {
    ...base,
    eligible: true,
    amount,
    reasons: [],
    steps,
    loan: {
      years,
      deferralYears: 0,
      annualRatePercent: Number(p.ratePercent),
      ...(p.optionalDeferral ? { optionalDeferral: true } : {}),
    },
  };
}

/** Longest duration (years) of the Action Logement accession loan on `date` (free duration up to it), or null. */
export function alMaxYears(date: string): number | null {
  const v = getRuleVersion(RULE, date);
  return v ? (v.parameters as { maxYears: number }).maxYears : null;
}
