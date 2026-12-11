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
