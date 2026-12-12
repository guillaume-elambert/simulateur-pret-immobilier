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
 * Splits `total` between loans at the lowest cost over their life, keeping the monthly payment under `target` (cents
 * per month, for these loans only): one loan alone, or two loans mixed so that the payment reaches the ceiling.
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
  const cost = (l: SplitLoan) => total * l.factor;
  const lowest = loans.reduce((x, y) => (y.factor < x.factor ? y : x));
  if (target <= cost(lowest)) {
    amounts.set(lowest.id, total);
    return { amounts, outcome: 'below_range' };
  }
  // The target is a ceiling: take the split that costs the least over the loans' life while staying under it.
  // Linear programme with one inequality: the optimum is one loan alone, or two loans mixed up to the ceiling.
  let best: { life: number; fit: [SplitLoan, number] | [SplitLoan, number, SplitLoan] } | null = null;
  for (const l of loans) {
    if (cost(l) <= target && (best === null || l.cost < best.life)) best = { life: l.cost, fit: [l, 1] };
  }
  for (const lo of loans) {
    for (const hi of loans) {
      if (!(cost(lo) < target && target < cost(hi))) continue;
      const share = (target - cost(lo)) / (cost(hi) - cost(lo)); // part that goes to the heavier loan
      const life = (1 - share) * lo.cost + share * hi.cost;
      if (best === null || life < best.life - 1e-12) best = { life, fit: [lo, share, hi] };
    }
  }
  if (best === null || best.fit.length === 2) {
    const only = best === null ? lowest : best.fit[0];
    amounts.set(only.id, total);
    const highest = loans.reduce((x, y) => (y.factor > x.factor ? y : x));
    // Every split fits under the ceiling when even the heaviest loan alone does: the limit is not binding.
    return { amounts, outcome: target >= cost(highest) ? 'above_range' : 'exact' };
  }
  const [lo, share, hi] = best.fit;
  const toHi = Math.min(total, Math.max(0, Math.round(total * share)));
  amounts.set(hi.id, cents(toHi));
  amounts.set(lo.id, cents(total - toHi));
  return { amounts, outcome: 'exact' };
}
