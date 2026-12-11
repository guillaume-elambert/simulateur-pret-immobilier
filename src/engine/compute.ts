import type { SimulationInput } from '../domain/simulation';
import { existingDwellingFees, newDwellingFees, type FeesResult } from '../rules/fees';
import { amortize, type Amortization } from './amortization';
import { cents, sum, type Cents } from './cents';
import { buildPlan, type Plan } from './plan';
import { alerts, debtRatioPercent, remainingIncome, type Alert } from './ratios';
import { hcsfLimits } from '../rules/hcsf';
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
  /** Null without a net income. Insurance included, existing debt included. */
  debtRatioPercent: number | null;
  remainingIncome: Cents | null;
  alerts: Alert[];
}
export interface Computation {
  fees: FeesResult | null;
  /** False when fees could not be computed (new/build, no commune, rule not in force): project cost is then partial. */
  projectCostComplete: boolean;
  plan: Plan;
  rows: DurationRow[];
}

/** Pure: everything derived from inputs + rules + reference date (ADR-016). Nothing here is ever persisted. */
export function computeSimulation(
  sim: SimulationInput,
  date: string,
  firstTimeBuyer = sim.firstTimeBuyer ?? false,
): Computation {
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
        ...household(sim, cents(outflows[0] ?? 0), y || Math.max(...sim.loans.map((l) => l.years)), date),
      });
    }
  }
  return { fees, projectCostComplete, plan, rows };
}

function household(sim: SimulationInput, monthly: Cents, years: number, date: string) {
  const income = sim.netMonthlyIncomeCents;
  const ratio =
    income && income > 0
      ? debtRatioPercent({
          newMonthlyPayments: monthly,
          existingMonthlyDebt: cents(sim.existingMonthlyDebtCents ?? 0),
          netMonthlyIncome: cents(income),
        })
      : null;
  // Deferred occupancy (new build / construction) allows the longer HCSF term; limits come from the rules data.
  const limits = hcsfLimits(date, sim.acquisition !== 'existing');
  return {
    debtRatioPercent: ratio,
    remainingIncome:
      income && income > 0
        ? remainingIncome({
            newMonthlyPayments: monthly,
            existingMonthlyDebt: cents(sim.existingMonthlyDebtCents ?? 0),
            netMonthlyIncome: cents(income),
            otherMonthlyCharges: cents(sim.otherMonthlyChargesCents ?? 0),
          })
        : null,
    alerts: limits ? alerts(ratio, years, limits) : [],
  };
}
