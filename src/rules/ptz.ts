import { cents, D, toCents, type Cents } from '../engine/cents';
import type { Zone } from '../geo/search';
import type { AidResult, Line } from './aid';
import ptz from './data/ptz.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(ptz);
const DPE = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
export type Dpe = (typeof DPE)[number];

export interface PtzInput {
  usage: 'primary' | 'secondary' | 'rental';
  acquisition: 'existing' | 'new' | 'build';
  propertyType: 'house' | 'apartment';
  /** Effective zone (manual override or snapshot); null = outside the ABC zoning. */
  zone: Zone | null;
  occupants?: number;
  /** Sum of the reference tax incomes (RFR, year N-2) of every occupant. */
  referenceIncomeCents?: Cents;
  firstTimeBuyer?: boolean;
  priceCents: Cents;
  worksCents: Cents;
  dpeAfterWorks?: Dpe;
  /** ISO reference date, used as a proxy for the loan-offer date. */
  date: string;
}

interface Params {
  familyCoefficients: string[];
  costCeilingsCents: Record<string, number[]>;
  trancheLimitsCents: Record<string, number[]>;
  quotaPercent: { collective: number[]; individual: number[] };
  repayment: { deferralYears: number; totalYears: number }[];
  operationCostDivisor: number;
  existingZones: string[];
  minWorksSharePercent: number;
  minDpeAfterWorks: Dpe;
}

export function evaluatePtz(i: PtzInput): AidResult {
  const v = getRuleVersion(RULE, i.date);
  const base = {
    id: 'ptz',
    amount: null,
    steps: [] as Line[],
    sources: v?.sources.map(({ title, url }) => ({ title, url })) ?? [],
    confidence: (v?.confidence ?? 'unverified') as AidResult['confidence'],
    paidAt: 'closing' as const,
  };
  if (!v)
    return {
      ...base,
      eligible: null,
      reasons: [{ code: 'ptz.rule_not_in_force', params: { date: i.date } }],
    };
  const p = v.parameters as unknown as Params;
  const no: Line[] = [];
  const unknown: Line[] = [];

  if (i.usage !== 'primary') no.push({ code: 'ptz.usage' });
  if (i.firstTimeBuyer === false) no.push({ code: 'ptz.not_first_time' });
  if (i.firstTimeBuyer === undefined) unknown.push({ code: 'ptz.need_first_time' });
  if (i.zone === null) unknown.push({ code: 'ptz.need_zone' });
  const zoneKey = i.zone === null ? null : i.zone === 'A_bis' ? 'A' : i.zone;

  if (i.acquisition === 'existing') {
    if (zoneKey && !p.existingZones.includes(zoneKey))
      no.push({ code: 'ptz.existing_zone', params: { zone: zoneKey } });
    const total = i.priceCents + i.worksCents;
    if (total > 0 && (i.worksCents * 100) / total < p.minWorksSharePercent)
      no.push({ code: 'ptz.works_share', params: { min: p.minWorksSharePercent } });
    if (i.dpeAfterWorks === undefined) unknown.push({ code: 'ptz.need_dpe' });
    else if (DPE.indexOf(i.dpeAfterWorks) > DPE.indexOf(p.minDpeAfterWorks))
      no.push({ code: 'ptz.dpe', params: { min: p.minDpeAfterWorks } });
  }
  if (i.occupants === undefined || i.occupants < 1) unknown.push({ code: 'ptz.need_occupants' });
  if (i.referenceIncomeCents === undefined) unknown.push({ code: 'ptz.need_income' });

  const steps: Line[] = [];
  let tranche = -1;
  let amount: Cents | null = null;
  let loan: AidResult['loan'];
  if (zoneKey && i.occupants && i.occupants >= 1 && i.referenceIncomeCents !== undefined) {
    const n = Math.min(i.occupants, 8);
    const cost = cents(i.priceCents + i.worksCents);
    const retained = Math.max(i.referenceIncomeCents, toCents(new D(cost).div(p.operationCostDivisor)));
    const coef = new D(p.familyCoefficients[n - 1]!);
    const perUnit = new D(retained).div(coef);
    tranche = p.trancheLimitsCents[zoneKey]!.findIndex((l) => perUnit.lte(l));
    steps.push({
      code: 'ptz.step_income',
      params: {
        retained: retained / 100,
        coef: coef.toString(),
        perUnit: Math.round(perUnit.toNumber()) / 100,
      },
    });
    if (tranche === -1) no.push({ code: 'ptz.income_above' });
    else {
      const ceiling = p.costCeilingsCents[zoneKey]![Math.min(n, 5) - 1]!;
      const quotas =
        i.propertyType === 'house' && i.acquisition !== 'existing'
          ? p.quotaPercent.individual
          : p.quotaPercent.collective;
      const quota = quotas[tranche]!;
      const base = Math.min(cost, ceiling);
      amount = toCents(new D(base).mul(quota).div(100));
      loan = { years: p.repayment[tranche]!.totalYears, deferralYears: p.repayment[tranche]!.deferralYears };
      steps.push({ code: 'ptz.step_tranche', params: { tranche: tranche + 1 } });
      steps.push({
        code: 'ptz.step_cost',
        params: { cost: cost / 100, ceiling: ceiling / 100, base: base / 100 },
      });
      steps.push({ code: 'ptz.step_amount', params: { quota, amount: amount / 100 } });
      steps.push({ code: 'ptz.step_loan', params: { years: loan.years, deferral: loan.deferralYears } });
    }
  }
  steps.push({ code: 'ptz.step_not_capped' });

  if (no.length) return { ...base, eligible: false, amount: cents(0), reasons: no, steps };
  if (unknown.length || amount === null) return { ...base, eligible: null, reasons: unknown, steps };
  return { ...base, eligible: true, amount, reasons: [], steps, loan };
}
