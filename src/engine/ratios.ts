import { cents, type Cents } from './cents';

export interface RatioInput {
  /** Monthly payments of the project, insurance included. */
  newMonthlyPayments: Cents;
  existingMonthlyDebt: Cents;
  netMonthlyIncome: Cents;
  otherMonthlyCharges?: Cents;
}
/** Debt ratio in percent with 2 decimals, integer arithmetic (basis points). */
export function debtRatioPercent(i: RatioInput): number | null {
  if (i.netMonthlyIncome <= 0) return null;
  const bp = Math.round(((i.newMonthlyPayments + i.existingMonthlyDebt) * 10000) / i.netMonthlyIncome);
  return bp / 100;
}
export function remainingIncome(i: RatioInput): Cents {
  return cents(
    i.netMonthlyIncome - i.newMonthlyPayments - i.existingMonthlyDebt - (i.otherMonthlyCharges ?? 0),
  );
}
/** Income required for a target ratio (percent, from rules), rounded up to the cent. */
export function minimumIncome(
  i: Pick<RatioInput, 'newMonthlyPayments' | 'existingMonthlyDebt'>,
  targetPercent: number,
): Cents {
  return cents(Math.ceil(((i.newMonthlyPayments + i.existingMonthlyDebt) * 100) / targetPercent));
}

export interface AlertLimits {
  maxDebtRatioPercent: number;
  maxYears: number;
  /** Relative tolerance on the debt-ratio limit (0.015 = 1.5 %). */
  tolerance?: number;
}
export type Alert =
  | { code: 'debt_ratio'; value: number; limit: number }
  | { code: 'deferral_ratio'; value: number; limit: number }
  | { code: 'duration'; value: number; limit: number }
  | { code: 'usury'; value: number; limit: number };
/** Indicative alerts, never blocking. Limits come from the rules data (HCSF), not from this file. */
export function alerts(ratio: number | null, years: number, l: AlertLimits): Alert[] {
  const out: Alert[] = [];
  if (ratio !== null && ratio > l.maxDebtRatioPercent * (1 + (l.tolerance ?? 0)))
    out.push({ code: 'debt_ratio', value: ratio, limit: l.maxDebtRatioPercent });
  if (years > l.maxYears) out.push({ code: 'duration', value: years, limit: l.maxYears });
  return out;
}

/** How far a comparison row is from respecting every limit: the sum of the relative excesses of its alerts (0 = viable). */
export function violation(alerts: readonly Alert[]): number {
  return alerts.reduce((sum, a) => sum + Math.max(0, (a.value - a.limit) / a.limit), 0);
}

type Rankable = { alerts: readonly Alert[]; shortfall: number; creditCost: number };
/** Respects the payment limit and every alert limit. */
export const isViable = (r: Rankable): boolean => r.alerts.length === 0 && r.shortfall === 0;

/**
 * Sort order of comparable plans (negative: `a` first). Viable plans first, the one that costs the least over the life of
 * the credit first; then the ones that come closest to the limits: smallest relative excess of the alerts (debt ratio, maximum term), least
 * capital over the payment limit, then the cheaper credit.
 */
export function compareRows(a: Rankable, b: Rankable): number {
  if (isViable(a) !== isViable(b)) return isViable(a) ? -1 : 1;
  if (isViable(a)) return a.creditCost - b.creditCost;
  return (
    violation(a.alerts) - violation(b.alerts) || a.shortfall - b.shortfall || a.creditCost - b.creditCost
  );
}
