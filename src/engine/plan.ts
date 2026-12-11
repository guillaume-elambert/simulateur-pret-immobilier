import { cents, sum, type Cents } from './cents';

/** The three amounts of SPEC §5.1. They are never mixed. */
export interface PlanInput {
  price: Cents;
  works: Cents;
  /** Notary, taxes, construction extras... supplied by the caller (from rules); the engine invents none. */
  additionalCosts: Cents;
  /** Guarantee, application/broker fees, interim interest. */
  financingCosts: Cents;
  contribution: Cents;
  /** Loans and aids with a typed amount. */
  fixedResources: readonly Cents[];
}
export interface Plan {
  /** 1. Cost of the project (borrower insurance excluded). */
  projectCost: Cents;
  /** 2. Financing need = project cost + financing costs. */
  financingNeed: Cents;
  /** Remaining to borrow once contribution and fixed resources are deducted (>= 0). */
  remainingToFinance: Cents;
  /** > 0 when resources exceed the need. */
  surplus: Cents;
}

export function buildPlan(i: PlanInput): Plan {
  const projectCost = sum([i.price, i.works, i.additionalCosts]);
  const financingNeed = cents(projectCost + i.financingCosts);
  const resources = sum([i.contribution, ...i.fixedResources]);
  const gap = financingNeed - resources;
  return {
    projectCost,
    financingNeed,
    remainingToFinance: cents(Math.max(0, gap)),
    surplus: cents(Math.max(0, -gap)),
  };
}
