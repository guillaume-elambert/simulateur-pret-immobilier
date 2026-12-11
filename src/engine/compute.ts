import type { SimulationInput } from '../domain/simulation';
import { existingDwellingFees, newDwellingFees, type FeesResult } from '../rules/fees';
import { amortize, type Amortization } from './amortization';
import { cents, sum, type Cents } from './cents';
import { buildPlan, type Plan } from './plan';
import { alerts, debtRatioPercent, remainingIncome, type Alert } from './ratios';
import { hcsfLimits } from '../rules/hcsf';
import type { AidResult } from '../rules/aid';
import { evaluatePtz } from '../rules/ptz';
import { evaluateActionLogementAccession } from '../rules/actionLogement';
import { evaluateActionLogementWorks } from '../rules/actionLogementWorks';
import { evaluateEcoPtz } from '../rules/ecoPtz';
import { evaluatePel } from '../rules/pel';
import { guaranteeAmount, guaranteeEstimate, type GuaranteeKind } from '../rules/financingCosts';
import { evaluateMprAmpleur } from '../rules/maprimerenov';
import { departmentOf } from '../rules/fees';
import type { Zone } from '../geo/search';
import { taeg } from './taeg';
import { usuryLimitPercent } from '../rules/usury';

export interface DurationRow {
  years: number;
  monthlyWithoutInsurance: Cents;
  monthlyWithInsurance: Cents;
  /** Highest monthly payment (insurance included) over the whole term: differs from month 1 when a loan is deferred. */
  peakMonthlyWithInsurance: Cents;
  /** Instalment of a loan released after the works, added on top of the peak for the debt ratio. */
  postWorksMonthly: Cents;
  totalInterest: Cents;
  totalInsurance: Cents;
  /** SPEC 5.1: interest + insurance + guarantee + application fee. Brokerage is shown apart (as in the APR). */
  creditCost: Cents;
  /** Actuarial rate on payments + insurance; excludes guarantee and application fees (not modelled yet). */
  taegPercent: number | null;
  /** Rate compared with the usury ceiling: bank loans only, brokerage and all lender costs included (art. R314-4). Null when it cannot be computed. */
  usuryRatePercent: number | null;
  /** Null without a net income. Insurance included, existing debt included. */
  debtRatioPercent: number | null;
  remainingIncome: Cents | null;
  alerts: Alert[];
}
export interface FinancingCosts {
  guarantee: {
    kind: GuaranteeKind | null;
    /** Indicative rate (percent of the bank capital), null when no rule is in force on the date ("à confirmer"). */
    ratePercent: number | null;
    /** Capital the guarantee is computed on (bank loans). */
    base: Cents;
    /** Amount used in the plan: the manual amount if given, else rate x base, else 0. */
    amount: Cents;
    manual: boolean;
    confidence: 'official' | 'secondary' | 'unverified';
    sources: { title: string; url: string }[];
  };
  application: Cents;
  broker: Cents;
  total: Cents;
}

export interface Computation {
  fees: FeesResult | null;
  /** False when fees could not be computed (new/build, no commune, rule not in force): project cost is then partial. */
  projectCostComplete: boolean;
  plan: Plan;
  rows: DurationRow[];
  aids: AidResult[];
  /** Instalment of a loan released after the works (0 if none chosen), shown even when no bank loan produces a row. */
  postWorksMonthly: Cents;
  /** Grants paid after the works that the user chose: cash to advance (never deducted from the amount to borrow). */
  cashAdvance: Cents;
  /** Remaining to borrow that no loan of the simulation is set to cover (no "remaining" loan): shown as a warning. */
  uncoveredNeed: Cents;
  /** Non-blocking notices about the loan set-up (codes, translated by the UI). */
  warnings: ('extra_remaining_loan' | 'guarantee_on_surplus')[];
  /** Guarantee, application and brokerage fees: part of the financing need (SPEC 5.1), not of the project cost. */
  financingCosts: FinancingCosts;
}

/** Pure: everything derived from inputs + rules + reference date (ADR-016). Nothing here is ever persisted. */
/** `ctx.zone`: zone of the commune from the reference data; a manual override on the simulation takes precedence. */
export function computeSimulation(
  sim: SimulationInput,
  date: string,
  ctx: { zone?: Zone | null } = {},
): Computation {
  const firstTimeBuyer = sim.firstTimeBuyer ?? false;
  const zone = sim.zoneOverride ?? ctx.zone ?? null;
  const price = cents(sim.priceCents);
  const known = sim.communeInsee && price > 0;
  const fees =
    sim.acquisition === 'existing' && known
      ? existingDwellingFees({ priceCents: price, insee: sim.communeInsee!, firstTimeBuyer, date })
      : sim.acquisition === 'new' && price > 0
        ? newDwellingFees({ priceCents: price, date })
        : null; // land + construction: not modelled yet
  const feesTotal = fees?.total ?? cents(0);
  // No explicit choice = automatic: every aid that turns out applicable is used. An explicit list overrides it.
  const chosen = (id: string) => sim.selectedAids === undefined || sim.selectedAids.includes(id);
  const eco = evaluateEcoPtz({
    usage: sim.usage,
    acquisition: sim.acquisition,
    category: sim.ecoWorksCategory,
    // The eco-PTZ cannot finance more works than the project contains.
    worksCents:
      sim.ecoWorksCents === undefined ? undefined : cents(Math.min(sim.ecoWorksCents, sim.worksCents)),
    dwellingOver2Years: sim.dwellingOver2Years,
    rgeContractors: sim.rgeContractors,
    globalConditionsMet: sim.ecoGlobalConditionsMet,
    date,
  });
  // Works financed by the eco-PTZ are excluded from the PTZ operation cost.
  const ecoFinanced = chosen('eco_ptz') && eco.eligible === true && eco.amount ? eco.amount : 0;
  const ptz = evaluatePtz({
    usage: sim.usage,
    acquisition: sim.acquisition,
    propertyType: sim.propertyType,
    zone,
    occupants: sim.occupants,
    referenceIncomeCents:
      sim.referenceIncomeCents === undefined ? undefined : cents(sim.referenceIncomeCents),
    firstTimeBuyer: sim.firstTimeBuyer,
    priceCents: price,
    worksCents: cents(Math.max(0, sim.worksCents - ecoFinanced)),
    dpeAfterWorks: sim.dpeAfterWorks,
    date,
  });
  const pel = evaluatePel({
    usage: sim.usage,
    openedOn: sim.pelOpenedOn,
    rightsCents: sim.pelRightsCents === undefined ? undefined : cents(sim.pelRightsCents),
    years: sim.pelYears,
    planTermReached: sim.pelPlanTermReached,
    date,
  });
  const pelAmount = chosen('pel_loan') && pel.eligible === true && pel.amount ? pel.amount : 0;
  const ptzAmount = chosen('ptz') && ptz.eligible === true && ptz.amount ? ptz.amount : 0;
  // A hand-entered Action Logement loan is the same aid: it is not 'other support' for the computed one.
  const manualAl = sim.loans.some((l) => l.kind === 'action_logement' && (l.amountCents ?? 0) > 0);
  const userFixed = sim.loans
    .filter((l) => l.amountMode === 'fixed' && l.kind !== 'action_logement')
    .reduce((acc, l) => acc + (l.amountCents ?? 0), 0);
  // Action Logement: total cost = project cost (price + works + fees); other support = other loans and aids, contribution excluded.
  const al = evaluateActionLogementAccession({
    usage: sim.usage,
    acquisition: sim.acquisition,
    zone,
    occupants: sim.occupants,
    referenceIncomeCents:
      sim.referenceIncomeCents === undefined ? undefined : cents(sim.referenceIncomeCents),
    firstTimeBuyer: sim.firstTimeBuyer,
    noPropertyLast10Years: sim.noPropertyLast10Years,
    privateEmployer10Plus: sim.privateEmployer10Plus,
    totalCostCents: cents(price + sim.worksCents + feesTotal),
    otherSupportCents: cents(userFixed + ptzAmount + pelAmount),
    date,
  });
  // Point 1: eligible with nothing to finance. Point 2: a hand-entered Action Logement loan already covers the aid.
  const alResult =
    al.eligible === true && al.amount === 0
      ? { ...al, reasons: [...al.reasons, { code: 'al.nothing_to_finance' }] }
      : chosen('al_pret_accession') && manualAl
        ? { ...al, reasons: [...al.reasons, { code: 'al.manual_loan_present' }] }
        : al;
  const mpr = evaluateMprAmpleur({
    usage: sim.usage,
    acquisition: sim.acquisition,
    propertyType: sim.propertyType,
    department: sim.communeInsee ? departmentOf(sim.communeInsee) : undefined,
    occupants: sim.occupants,
    referenceIncomeN1Cents:
      sim.referenceIncomeN1Cents === undefined ? undefined : cents(sim.referenceIncomeN1Cents),
    dwellingOver15Years: sim.dwellingOver15Years,
    dpeBeforeWorks: sim.dpeBeforeWorks,
    dpeAfterWorks: sim.dpeAfterWorks,
    insulationPosts: sim.insulationPosts,
    rgeContractors: sim.rgeContractors,
    fossilHeatingAfterWorks: sim.fossilHeatingAfterWorks,
    // The grant cannot be computed on more works than the project contains.
    worksHtCents:
      sim.mprWorksHtCents === undefined ? undefined : cents(Math.min(sim.mprWorksHtCents, sim.worksCents)),
    date,
  });
  const alWorks = evaluateActionLogementWorks({
    usage: sim.usage,
    privateEmployer10Plus: sim.privateEmployer10Plus,
    eligibleWorks: sim.alWorksEligible,
    worksCents: cents(sim.worksCents),
    years: sim.alWorksYears,
    date,
  });
  const aids = [ptz, alResult, pel, alWorks, eco, mpr];
  // SPEC 5.3: a grant paid after the works is a cash advance, not a deduction from the loan.
  const cashAdvanceRaw = sum(
    aids
      .filter((a) => chosen(a.id) && a.eligible === true && a.amount && !a.loan && a.paidAt === 'after_works')
      .map((a) => a.amount!),
  );
  // What is advanced until the payments cannot exceed the works of the project.
  const cashAdvance = cents(Math.min(cashAdvanceRaw, sim.worksCents));
  // Chosen, eligible aids enter the plan as fixed loans (ids that are not UUIDs mark synthetic loans).
  // Loans released after the works (Action Logement works loan): repaid later, so counted in the monthly burden only.
  const postWorks = aids.find((a) => chosen(a.id) && a.eligible === true && a.amount && a.repaidAfterWorks);
  const postWorksMonthly = postWorks
    ? amortize({
        principal: postWorks.amount!,
        months: postWorks.repaidAfterWorks!.years * 12,
        annualRatePercent: postWorks.repaidAfterWorks!.annualRatePercent,
      }).monthlyPayment
    : cents(0);
  const aidKind: Record<string, SimulationInput['loans'][number]['kind']> = {
    ptz: 'ptz',
    al_pret_accession: 'action_logement',
    pel_loan: 'pel',
  };
  const aidLoans: SimulationInput['loans'] = aids
    .filter(
      (a) =>
        chosen(a.id) &&
        a.eligible === true &&
        a.amount &&
        a.loan &&
        !(a.id === 'al_pret_accession' && manualAl),
    )
    .map((a) => ({
      id: `aid:${a.id}`,
      kind: aidKind[a.id] ?? 'other',
      amountMode: 'fixed' as const,
      amountCents: a.amount!,
      years: a.loan!.years,
      annualRatePercent: a.loan!.annualRatePercent ?? 0,
      ...(a.loan!.deferralYears > 0
        ? { deferral: { kind: 'total' as const, months: a.loan!.deferralYears * 12 } }
        : {}),
    }));
  const loans: SimulationInput['loans'] = [...sim.loans, ...aidLoans];
  const fixed = loans.filter((l) => l.amountMode === 'fixed').map((l) => cents(l.amountCents ?? 0));
  // Financing costs depend on the bank capital, which depends on the remaining to finance, which depends on the
  // financing costs: iterate to the (integer) fixed point. The rate is < 100 %, so it converges in a few steps.
  const gKind: GuaranteeKind | null = sim.guaranteeKind ?? null;
  const gEstimate = gKind ? guaranteeEstimate(gKind, date) : null;
  const applicationFee = cents(sim.applicationFeeCents ?? 0);
  const brokerFee = cents(sim.brokerFeeCents ?? 0);
  const manualGuarantee = sim.guaranteeOverrideCents !== undefined && sim.guaranteeOverrideCents > 0;
  const bankCapital = (remaining: Cents): Cents => {
    let remainingUsed = false;
    let total = 0;
    for (const l of loans) {
      const isRemaining = l.amountMode === 'remaining' && !remainingUsed;
      if (l.amountMode === 'remaining') remainingUsed = true;
      if (l.kind !== 'bank') continue;
      total += l.amountMode === 'fixed' ? (l.amountCents ?? 0) : isRemaining ? remaining : 0;
    }
    return cents(total);
  };
  const planWith = (financingCosts: Cents) =>
    buildPlan({
      price,
      works: cents(sim.worksCents),
      additionalCosts: feesTotal,
      financingCosts,
      contribution: cents(sim.contributionCents),
      fixedResources: fixed,
    });
  const guaranteeFor = (base: Cents): Cents =>
    manualGuarantee
      ? cents(sim.guaranteeOverrideCents!)
      : gEstimate?.ratePercent != null
        ? guaranteeAmount(base, gEstimate.ratePercent)
        : cents(0);
  let costs = cents(applicationFee + brokerFee + (manualGuarantee ? sim.guaranteeOverrideCents! : 0));
  let plan = planWith(costs);
  for (let k = 0; k < 50; k++) {
    const next = cents(applicationFee + brokerFee + guaranteeFor(bankCapital(plan.remainingToFinance)));
    if (next === costs) break;
    costs = next;
    plan = planWith(costs);
  }
  const guaranteeBase = bankCapital(plan.remainingToFinance);
  const financingCosts: FinancingCosts = {
    guarantee: {
      kind: gKind,
      ratePercent: manualGuarantee ? null : (gEstimate?.ratePercent ?? null),
      base: guaranteeBase,
      amount: guaranteeFor(guaranteeBase),
      manual: manualGuarantee,
      confidence: gEstimate?.confidence ?? 'official',
      sources: gEstimate?.sources ?? [],
    },
    application: applicationFee,
    broker: brokerFee,
    total: costs,
  };
  const projectCostComplete = (fees !== null && !fees.partial) || price === 0;

  // TAEG: guarantee and application fee are lender-linked costs (brokerage is not imposed by the lender: excluded).
  const upfrontTaegCosts = cents(financingCosts.guarantee.amount + financingCosts.application);
  const years = sim.comparedYears ?? [10, 15, 20, 25, 30];
  const hasRemaining = loans.some((l) => l.amountMode === 'remaining');
  const rows: DurationRow[] = [];
  if (plan.remainingToFinance > 0 || loans.some((l) => (l.amountCents ?? 0) > 0)) {
    for (const y of hasRemaining ? years : [0]) {
      let remainingUsed = false;
      const parts: { principal: Cents; a: Amortization; bank: boolean; years: number }[] = [];
      for (const l of loans) {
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
          bank: l.kind === 'bank',
          years: months / 12,
          a: amortize({
            principal,
            months,
            annualRatePercent: l.annualRatePercent,
            insuranceRatePercent: l.insuranceRatePercent ?? 0,
            ...(l.deferral ? { deferral: l.deferral } : {}),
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
      // Regular monthly flow: the final instalment of each loan absorbs accumulated rounding and is not a real peak.
      const regular = Array.from({ length: longest }, (_, k) =>
        parts.reduce((acc, p) => {
          const row = p.a.schedule[k];
          if (!row) return acc;
          const pay = k === p.a.schedule.length - 1 ? Math.min(row.payment, p.a.monthlyPayment) : row.payment;
          return acc + pay + row.insurance;
        }, 0),
      );
      const peak = cents(Math.max(...regular));
      // Usury: lender-imposed and intermediary costs all fall on the bank loans (the guarantee is computed on them).
      const bankParts = parts.filter((p) => p.bank);
      const bankLongest = Math.max(0, ...bankParts.map((p) => p.a.schedule.length));
      const bankOutflows = Array.from({ length: bankLongest }, (_, k) =>
        bankParts.reduce(
          (acc, p) => acc + (p.a.schedule[k] ? p.a.schedule[k]!.payment + p.a.schedule[k]!.insurance : 0),
          0,
        ),
      );
      const usuryRate =
        bankParts.length > 0
          ? taeg(
              cents(
                sum(bankParts.map((p) => p.principal)) -
                  financingCosts.guarantee.amount -
                  financingCosts.application -
                  financingCosts.broker,
              ),
              bankOutflows,
            )
          : null;
      const usuryLimit =
        bankParts.length > 0 ? usuryLimitPercent(date, Math.max(...bankParts.map((p) => p.years))) : null;
      const borrowed = sum(parts.map((p) => p.principal));
      const interest = sum(parts.map((p) => p.a.totalInterest));
      const insurance = sum(parts.map((p) => p.a.totalInsurance));
      rows.push({
        years: y || Math.max(...loans.map((l) => l.years)),
        monthlyWithoutInsurance: sum(parts.map((p) => p.a.monthlyPayment)),
        monthlyWithInsurance: cents(outflows[0] ?? 0),
        peakMonthlyWithInsurance: peak,
        postWorksMonthly,
        totalInterest: interest,
        totalInsurance: insurance,
        creditCost: cents(interest + insurance + upfrontTaegCosts),
        taegPercent: taeg(cents(borrowed - upfrontTaegCosts), outflows),
        usuryRatePercent: usuryRate,
        ...(() => {
          const h = household(
            sim,
            cents(peak + postWorksMonthly),
            y || Math.max(...loans.map((l) => l.years)),
            date,
          );
          return usuryRate !== null && usuryLimit !== null && usuryRate > usuryLimit
            ? { ...h, alerts: [...h.alerts, { code: 'usury' as const, value: usuryRate, limit: usuryLimit }] }
            : h;
        })(),
      });
    }
  }
  return {
    fees,
    projectCostComplete,
    plan,
    rows,
    aids,
    cashAdvance,
    postWorksMonthly,
    financingCosts,
    uncoveredNeed: hasRemaining ? cents(0) : plan.remainingToFinance,
    warnings: [
      // Only the first "remaining" loan receives the amount to borrow; the others get 0.
      ...(sim.loans.filter((l) => l.amountMode === 'remaining').length > 1
        ? (['extra_remaining_loan'] as const)
        : []),
      // The guarantee is charged on the whole bank capital, even when fixed loans and aids exceed the need.
      ...(plan.surplus > 0 && guaranteeBase > 0 ? (['guarantee_on_surplus'] as const) : []),
    ],
  };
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
