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
}
export type Alert =
  | { code: 'debt_ratio'; value: number; limit: number }
  | { code: 'duration'; value: number; limit: number }
  | { code: 'usury'; value: number; limit: number };
/** Indicative alerts, never blocking. Limits come from the rules data (HCSF), not from this file. */
export function alerts(ratio: number | null, years: number, l: AlertLimits): Alert[] {
  const out: Alert[] = [];
  if (ratio !== null && ratio > l.maxDebtRatioPercent)
    out.push({ code: 'debt_ratio', value: ratio, limit: l.maxDebtRatioPercent });
  if (years > l.maxYears) out.push({ code: 'duration', value: years, limit: l.maxYears });
  return out;
}

/** How far a comparison row is from respecting every limit: the sum of the relative excesses of its alerts (0 = viable). */
export function violation(alerts: readonly Alert[]): number {
  return alerts.reduce((sum, a) => sum + Math.max(0, (a.value - a.limit) / a.limit), 0);
}

/**
 * Compared durations from the most to the least advisable: viable ones first (shortest, so cheapest, first), then the
 * ones closest to the limits (smallest relative excess of the debt ratio and of the maximum term), the cheaper credit
 * breaking ties. Pure; the input is not modified.
 */
export function rankRows<T extends { years: number; creditCost: number; alerts: readonly Alert[] }>(
  rows: readonly T[],
): T[] {
  return rows
    .map((r) => ({ r, v: violation(r.alerts) }))
    .sort((a, b) => a.v - b.v || (a.v === 0 ? 0 : a.r.creditCost - b.r.creditCost) || a.r.years - b.r.years)
    .map((x) => x.r);
}
