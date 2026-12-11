import { cents, type Cents } from '../engine/cents';
import type { AidResult, Line } from './aid';
import eco from './data/eco_ptz.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(eco);

export const ECO_CATEGORIES = ['windows', 'single', 'two', 'three_plus', 'global', 'anc'] as const;
export type EcoCategory = (typeof ECO_CATEGORIES)[number];

export interface EcoPtzInput {
  usage: 'primary' | 'secondary' | 'rental';
  acquisition: 'existing' | 'new' | 'build';
  category?: EcoCategory;
  /** Cost of the eligible works the user wants to finance with the eco-PTZ. */
  worksCents?: Cents;
  /** Dwelling completed more than 2 years ago. */
  dwellingOver2Years?: boolean;
  /** Works carried out by RGE-qualified companies (not required for non-collective sanitation). */
  rgeContractors?: boolean;
  /** Global renovation only: audit with a 2-class gain (and heating/hot-water decarbonisation for a house). */
  globalConditionsMet?: boolean;
  date: string;
}

interface Params {
  ceilingsCents: Record<EcoCategory, number>;
  years: { default: number; global: number };
  rgeNotRequiredFor: EcoCategory[];
}

export function evaluateEcoPtz(i: EcoPtzInput): AidResult {
  const v = getRuleVersion(RULE, i.date);
  const base = {
    id: 'eco_ptz',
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
      reasons: [{ code: 'eco.rule_not_in_force', params: { date: i.date } }],
    };
  const p = v.parameters as unknown as Params;
  const no: Line[] = [];
  const unknown: Line[] = [];

  if (i.usage === 'secondary') no.push({ code: 'eco.usage' });
  if (i.acquisition !== 'existing') no.push({ code: 'eco.not_existing' });
  else if (i.dwellingOver2Years === false) no.push({ code: 'eco.too_recent' });
  else if (i.dwellingOver2Years === undefined) unknown.push({ code: 'eco.need_age' });
  if (!i.category) unknown.push({ code: 'eco.need_category' });
  if (!i.worksCents || i.worksCents <= 0) unknown.push({ code: 'eco.need_works' });
  if (i.category && !p.rgeNotRequiredFor.includes(i.category)) {
    if (i.rgeContractors === false) no.push({ code: 'eco.rge' });
    if (i.rgeContractors === undefined) unknown.push({ code: 'eco.need_rge' });
  }
  if (i.category === 'global') {
    if (i.globalConditionsMet === false) no.push({ code: 'eco.global_conditions' });
    if (i.globalConditionsMet === undefined) unknown.push({ code: 'eco.need_global' });
  }

  const steps: Line[] = [];
  let amount: Cents | null = null;
  let years = p.years.default;
  if (i.category && i.worksCents && i.worksCents > 0) {
    const ceiling = p.ceilingsCents[i.category];
    amount = cents(Math.min(i.worksCents, ceiling));
    years = i.category === 'global' ? p.years.global : p.years.default;
    steps.push({
      code: 'eco.step_amount',
      params: { works: i.worksCents / 100, ceiling: ceiling / 100, amount: amount / 100 },
    });
    steps.push({ code: 'eco.step_loan', params: { years } });
  }
  steps.push({ code: 'eco.step_ptz_cost' });

  if (no.length) return { ...base, eligible: false, amount: cents(0), reasons: no, steps };
  if (unknown.length || amount === null) return { ...base, eligible: null, reasons: unknown, steps };
  return {
    ...base,
    eligible: true,
    amount,
    reasons: [],
    steps,
    loan: { years, deferralYears: 0, annualRatePercent: 0 },
  };
}
