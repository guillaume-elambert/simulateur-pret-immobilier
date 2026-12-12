import { amortize, type Deferral } from './amortization';
import { cents, type Cents } from './cents';

/** A loan that receives part of the amount left to finance. `factor` = peak monthly cost (insurance included) per cent borrowed. */
export interface SplitLoan {
  id: string;
  factor: number;
  /** Interest + insurance paid over the whole term, per cent borrowed: what the loan costs. */
  cost: number;
}
export type SplitOutcome =
  /** No target: the amount is shared equally. */
  | 'equal'
  /** The target lies inside the achievable range: amounts chosen to reach it. */
  | 'exact'
  /** The target is lower than the cheapest split: everything goes to the loan with the lowest monthly cost. */
  | 'below_range'
  /**
   * The target is higher than any split can reach, i.e. the need does not require that much: the payment limit is
   * not binding, so everything goes to the loan that costs the least over its whole life.
   */
  | 'above_range';

/**
 * Monthly cost per cent borrowed for one loan, from a reference amortisation (100 000 €). The monthly payment of a
 * loan is proportional to its principal, so the cost of any split is linear in the amounts. The final instalment
 * (which absorbs rounding) is not a real peak and is ignored, as in the results table.
 */
export function monthlyFactor(t: {
  months: number;
  annualRatePercent: number;
  insuranceRatePercent?: number;
  deferral?: Deferral;
}): number {
  const principal = cents(10_000_000);
  const a = amortize({ principal, ...t });
  const rows = a.schedule.length > 1 ? a.schedule.slice(0, -1) : a.schedule;
  return Math.max(...rows.map((r) => r.payment + r.insurance)) / principal;
}

/** Interest and insurance paid over the whole term, per cent borrowed (reference amortisation of 100 000 €). */
export function lifetimeCostFactor(t: {
  months: number;
  annualRatePercent: number;
  insuranceRatePercent?: number;
  deferral?: Deferral;
}): number {
  const principal = cents(10_000_000);
  const a = amortize({ principal, ...t });
  return (a.totalInterest + a.totalInsurance) / principal;
}

/**
 * Splits `total` between loans so that the monthly payment gets as close as possible to `target` (cents per month,
 * for these loans only). Moves along the path "all in the cheapest loan -> ... -> all in the most expensive loan":
 * with two loans that is the single exact solution; with more, two neighbouring loans share the amount.
 * Amounts are integers and always add up to `total`.
 */
export function splitRemaining(
  total: Cents,
  loans: readonly SplitLoan[],
  target: number | null,
): { amounts: Map<string, Cents>; outcome: SplitOutcome } {
  const amounts = new Map<string, Cents>(loans.map((l) => [l.id, cents(0)]));
  if (loans.length === 0 || total <= 0) return { amounts, outcome: 'equal' };
  if (loans.length === 1 || target === null) {
    const base = Math.floor(total / loans.length);
    loans.forEach((l, i) => amounts.set(l.id, cents(i === 0 ? total - base * (loans.length - 1) : base)));
    return { amounts, outcome: 'equal' };
  }
  const sorted = [...loans].sort((a, b) => a.factor - b.factor);
  const cost = (l: SplitLoan) => total * l.factor;
  const lowest = sorted[0]!;
  const highest = sorted[sorted.length - 1]!;
  if (target <= cost(lowest)) {
    amounts.set(lowest.id, total);
    return { amounts, outcome: 'below_range' };
  }
  if (target >= cost(highest)) {
    // Any split fits under the limit: take the one that costs the least in interest and insurance.
    const cheapest = loans.reduce((a, b) => (b.cost < a.cost ? b : a));
    amounts.set(cheapest.id, total);
    return { amounts, outcome: 'above_range' };
  }
  let k = 0;
  while (k < sorted.length - 2 && target > cost(sorted[k + 1]!)) k++;
  const a = sorted[k]!;
  const b = sorted[k + 1]!;
  const span = cost(b) - cost(a);
  const share = span > 0 ? (target - cost(a)) / span : 0; // part of the total that goes to the more expensive loan
  const toB = Math.min(total, Math.max(0, Math.round(total * share)));
  amounts.set(b.id, cents(toB));
  amounts.set(a.id, cents(total - toB));
  return { amounts, outcome: 'exact' };
}
