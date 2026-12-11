import { cents, D, toCents, type Cents } from '../engine/cents';
import type { AidResult, Line } from './aid';
import mpr from './data/maprimerenov_ampleur.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(mpr);
const DPE = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
export type MprDpe = (typeof DPE)[number];
type Colour = 'blue' | 'yellow' | 'purple' | 'pink';

export interface MprInput {
  usage: 'primary' | 'secondary' | 'rental';
  acquisition: 'existing' | 'new' | 'build';
  propertyType: 'house' | 'apartment';
  /** Département code of the commune (Île-de-France ceilings differ). */
  department?: string;
  occupants?: number;
  /** Sum of the RFR of the household for year N-1. */
  referenceIncomeN1Cents?: Cents;
  dwellingOver15Years?: boolean;
  dpeBeforeWorks?: MprDpe;
  dpeAfterWorks?: MprDpe;
  /** Number of insulation posts (walls, floors, roof, windows), each covering 25 %+ of the surface. */
  insulationPosts?: number;
  rgeContractors?: boolean;
  /** House only: a fossil heating or hot-water system kept or installed after works. */
  fossilHeatingAfterWorks?: boolean;
  /** Eligible works, excluding VAT. */
  worksHtCents?: Cents;
  date: string;
}

interface Params {
  ratesPercent: Record<Colour, number>;
  expenseCeilingsHtCents: { gain2: number; gain3plus: number };
  minAgeYears: number;
  eligibleDpeBefore: MprDpe[];
  minClassGain: number;
  minInsulationPosts: number;
  idfDepartments: string[];
  incomeCeilingsCents: Record<'outsideIdf' | 'idf', Record<'blue' | 'yellow' | 'purple', number[]>>;
  extraPersonCents: Record<'outsideIdf' | 'idf', Record<'blue' | 'yellow' | 'purple', number>>;
}

export function evaluateMprAmpleur(i: MprInput): AidResult {
  const v = getRuleVersion(RULE, i.date);
  const base = {
    id: 'maprimerenov_ampleur',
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
      reasons: [{ code: 'mpr.rule_not_in_force', params: { date: i.date } }],
    };
  const p = v.parameters as unknown as Params;
  const no: Line[] = [];
  const unknown: Line[] = [];

  if (i.usage !== 'primary') no.push({ code: 'mpr.usage' });
  if (i.acquisition !== 'existing') no.push({ code: 'mpr.not_existing' });
  if (i.dwellingOver15Years === false) no.push({ code: 'mpr.too_recent', params: { years: p.minAgeYears } });
  if (i.dwellingOver15Years === undefined) unknown.push({ code: 'mpr.need_age' });
  if (i.rgeContractors === false) no.push({ code: 'mpr.rge' });
  if (i.rgeContractors === undefined) unknown.push({ code: 'mpr.need_rge' });
  if (i.dpeBeforeWorks === undefined) unknown.push({ code: 'mpr.need_dpe_before' });
  else if (!p.eligibleDpeBefore.includes(i.dpeBeforeWorks)) no.push({ code: 'mpr.dpe_before' });
  if (i.dpeAfterWorks === undefined) unknown.push({ code: 'mpr.need_dpe_after' });
  if (i.insulationPosts === undefined) unknown.push({ code: 'mpr.need_posts' });
  else if (i.insulationPosts < p.minInsulationPosts)
    no.push({ code: 'mpr.posts', params: { min: p.minInsulationPosts } });
  if (i.propertyType === 'house') {
    if (i.fossilHeatingAfterWorks === true) no.push({ code: 'mpr.fossil' });
    if (i.fossilHeatingAfterWorks === undefined) unknown.push({ code: 'mpr.need_fossil' });
  }
  if (!i.worksHtCents || i.worksHtCents <= 0) unknown.push({ code: 'mpr.need_works' });
  if (!i.occupants || i.occupants < 1) unknown.push({ code: 'mpr.need_occupants' });
  if (i.referenceIncomeN1Cents === undefined) unknown.push({ code: 'mpr.need_income' });
  if (i.department === undefined) unknown.push({ code: 'mpr.need_department' });
  else if (i.department.startsWith('97') || i.department.startsWith('98'))
    unknown.push({ code: 'mpr.overseas' });

  const steps: Line[] = [];
  let gain = -1;
  if (i.dpeBeforeWorks && i.dpeAfterWorks) {
    gain = DPE.indexOf(i.dpeBeforeWorks) - DPE.indexOf(i.dpeAfterWorks);
    if (gain < p.minClassGain) no.push({ code: 'mpr.gain', params: { min: p.minClassGain } });
  }

  let colour: Colour | null = null;
  if (
    i.occupants &&
    i.occupants >= 1 &&
    i.referenceIncomeN1Cents !== undefined &&
    i.department !== undefined
  ) {
    const zone = p.idfDepartments.includes(i.department) ? 'idf' : 'outsideIdf';
    const ceiling = (c: 'blue' | 'yellow' | 'purple') => {
      const t = p.incomeCeilingsCents[zone][c];
      return i.occupants! <= t.length
        ? t[i.occupants! - 1]!
        : t[t.length - 1]! + (i.occupants! - t.length) * p.extraPersonCents[zone][c];
    };
    colour =
      i.referenceIncomeN1Cents <= ceiling('blue')
        ? 'blue'
        : i.referenceIncomeN1Cents <= ceiling('yellow')
          ? 'yellow'
          : i.referenceIncomeN1Cents <= ceiling('purple')
            ? 'purple'
            : 'pink';
    steps.push({ code: 'mpr.step_colour', params: { colour, rfr: i.referenceIncomeN1Cents / 100, zone } });
  }
  steps.push({ code: 'mpr.step_after_works' });
  steps.push({ code: 'mpr.step_2027' });

  if (no.length) return { ...base, eligible: false, amount: cents(0), reasons: no, steps };
  if (unknown.length || colour === null) return { ...base, eligible: null, reasons: unknown, steps };

  const ceiling = gain >= 3 ? p.expenseCeilingsHtCents.gain3plus : p.expenseCeilingsHtCents.gain2;
  const expense = Math.min(i.worksHtCents!, ceiling);
  const rate = p.ratesPercent[colour];
  const amount = toCents(new D(expense).mul(rate).div(100));
  steps.push({
    code: 'mpr.step_amount',
    params: {
      works: i.worksHtCents! / 100,
      ceiling: ceiling / 100,
      expense: expense / 100,
      rate,
      amount: amount / 100,
      gain,
    },
  });
  return { ...base, eligible: true, amount, reasons: [], steps };
}
