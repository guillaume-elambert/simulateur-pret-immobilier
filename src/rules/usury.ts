import usury from './data/usury_immobilier.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(usury);

/** Usury ceiling (percent) for a fixed-rate mortgage of `years` on `date`, or null when no quarter is encoded ("à confirmer"). */
export function usuryLimitPercent(date: string, years: number): number | null {
  const v = getRuleVersion(RULE, date);
  if (!v) return null;
  const p = v.parameters as {
    fixedUnder10Percent: string;
    fixed10to20Percent: string;
    fixed20plusPercent: string;
  };
  return Number(
    years < 10 ? p.fixedUnder10Percent : years < 20 ? p.fixed10to20Percent : p.fixed20plusPercent,
  );
}
