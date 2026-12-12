import rates from './data/loan_rate_averages.json';
import insurance from './data/borrower_insurance_default.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RATES = RuleFileSchema.parse(rates);
const INSURANCE = RuleFileSchema.parse(insurance);

export interface LoanDefault {
  /** `null` when no rule is in force on that date ("à confirmer"): nothing is pre-filled then. */
  value: number | null;
  confidence: 'official' | 'secondary' | 'unverified';
  sourceUrl: string | null;
}

/** Average rate (percent, annual) of a fixed-rate mortgage of `years`, to pre-fill a new loan. */
export function averageRate(years: number, date: string): LoanDefault {
  const v = getRuleVersion(RATES, date);
  if (!v) return { value: null, confidence: 'unverified', sourceUrl: null };
  const p = v.parameters as { under10Percent: string; from10Percent: string; from20Percent: string };
  return {
    value: Number(years < 10 ? p.under10Percent : years < 20 ? p.from10Percent : p.from20Percent),
    confidence: v.confidence,
    sourceUrl: v.sources[0]?.url ?? null,
  };
}

/** Default borrower insurance rate (percent of the initial capital per year). Secondary: no official average exists. */
export function defaultInsuranceRate(date: string): LoanDefault {
  const v = getRuleVersion(INSURANCE, date);
  if (!v) return { value: null, confidence: 'unverified', sourceUrl: null };
  const p = v.parameters as { annualPercentOfCapital: string };
  return {
    value: Number(p.annualPercentOfCapital),
    confidence: v.confidence,
    sourceUrl: v.sources[0]?.url ?? null,
  };
}
