import hcsf from './data/hcsf_octroi.json';
import type { AlertLimits } from '../engine/ratios';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(hcsf);

/** Alert limits in force on `date`, or null (then no alert is shown and the UI says "à confirmer"). */
export function hcsfLimits(date: string, deferredOccupancy = false): AlertLimits | null {
  const v = getRuleVersion(RULE, date);
  if (!v) return null;
  const p = v.parameters as {
    maxDebtRatioPercent: string;
    maxYears: number;
    maxYearsDeferredOccupancy: number;
  };
  return {
    maxDebtRatioPercent: Number(p.maxDebtRatioPercent),
    maxYears: deferredOccupancy ? p.maxYearsDeferredOccupancy : p.maxYears,
  };
}
