import type { SimulationInput } from '../domain/simulation';
import { existingDwellingFees, newDwellingFees, type FeesResult } from '../rules/fees';
import { amortize, type Amortization } from './amortization';
import { cents, sum, type Cents } from './cents';
import { buildPlan, type Plan } from './plan';
import { taeg } from './taeg';

export interface DurationRow {
  years: number;
  monthlyWithoutInsurance: Cents;
  monthlyWithInsurance: Cents;
  totalInterest: Cents;
  totalInsurance: Cents;
  /** Borrowed total x months... = interest + insurance, fees excluded. */
  creditCost: Cents;
  /** Actuarial rate on payments + insurance; excludes guarantee and application fees (not modelled yet). */
  taegPercent: number | null;
}
export interface Computation {
  fees: FeesResult | null;
  /** False when fees could not be computed (new/build, no commune, rule not in force): project cost is then partial. */
  projectCostComplete: boolean;
  plan: Plan;
  rows: DurationRow[];
}

/** Pure: everything derived from inputs + rules + reference date (ADR-016). Nothing here is ever persisted. */
export function computeSimulation(sim: SimulationInput, date: string, firstTimeBuyer = false): Computation {
  const price = cents(sim.priceCents);
  const known = sim.communeInsee && price > 0;
  const fees =
    sim.acquisition === 'existing' && known
      ? existingDwellingFees({ priceCents: price, insee: sim.communeInsee!, firstTimeBuyer, date })
      : sim.acquisition === 'new' && price > 0
        ? newDwellingFees({ priceCents: price, date })
        : null; // land + construction: not modelled yet
  const feesTotal = fees?.total ?? cents(0);
  const fixed = sim.loans.filter((l) => l.amountMode === 'fixed').map((l) => cents(l.amountCents ?? 0));
  const plan = buildPlan({
    price,
    works: cents(sim.worksCents),
    additionalCosts: feesTotal,
    financingCosts: cents(0),
    contribution: cents(sim.contributionCents),
    fixedResources: fixed,
  });
  const projectCostComplete = (fees !== null && !fees.partial) || price === 0;

  const years = sim.comparedYears ?? [10, 15, 20, 25, 30];
  const hasRemaining = sim.loans.some((l) => l.amountMode === 'remaining');
  const rows: DurationRow[] = [];
  if (plan.remainingToFinance > 0 || sim.loans.some((l) => (l.amountCents ?? 0) > 0)) {
    for (const y of hasRemaining ? years : [0]) {
      let remainingUsed = false;
      const parts: { principal: Cents; a: Amortization }[] = [];
      for (const l of sim.loans) {
        const isRemaining = l.amountMode === 'remaining' && !remainingUsed;
        if (l.amountMode === 'remaining') remainingUsed = true;
        const principal =
          l.amountMode === 'fixed'
            ? cents(l.amountCents ?? 0)
            : isRemaining
              ? plan.remainingToFinance
              : cents(0);
        if (principal <= 0) continue;
        const months = (isRemaining && y > 0 ? y : l.years) * 12;
        parts.push({
          principal,
          a: amortize({
            principal,
            months,
            annualRatePercent: l.annualRatePercent,
            insuranceRatePercent: l.insuranceRatePercent ?? 0,
          }),
        });
      }
      if (parts.length === 0) continue;
      const longest = Math.max(...parts.map((p) => p.a.schedule.length));
      const outflows = Array.from({ length: longest }, (_, k) =>
        parts.reduce(
          (s, p) => s + (p.a.schedule[k] ? p.a.schedule[k]!.payment + p.a.schedule[k]!.insurance : 0),
          0,
        ),
      );
      const borrowed = sum(parts.map((p) => p.principal));
      const interest = sum(parts.map((p) => p.a.totalInterest));
      const insurance = sum(parts.map((p) => p.a.totalInsurance));
      rows.push({
        years: y || Math.max(...sim.loans.map((l) => l.years)),
        monthlyWithoutInsurance: sum(parts.map((p) => p.a.monthlyPayment)),
        monthlyWithInsurance: cents(outflows[0] ?? 0),
        totalInterest: interest,
        totalInsurance: insurance,
        creditCost: cents(interest + insurance),
        taegPercent: taeg(borrowed, outflows),
      });
    }
  }
  return { fees, projectCostComplete, plan, rows };
}
