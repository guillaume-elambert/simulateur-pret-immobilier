import { activeBankDeferral, DEFAULT_COMPARED_YEARS, type SimulationInput } from '../domain/simulation';
import { existingDwellingFees, newDwellingFees, type FeesResult } from '../rules/fees';
import { amortize, type Amortization, type LoanTerms } from './amortization';
import { cents, sum, type Cents } from './cents';
import { buildPlan, type Plan } from './plan';
import { alerts, debtRatioPercent, remainingIncome, type Alert } from './ratios';
import { hcsfLimits } from '../rules/hcsf';
import type { AidResult } from '../rules/aid';
import { evaluatePtz } from '../rules/ptz';
import { alMaxYears, evaluateActionLogementAccession } from '../rules/actionLogement';
import { evaluateActionLogementWorks } from '../rules/actionLogementWorks';
import { evaluateEcoPtz } from '../rules/ecoPtz';
import { evaluatePel, pelYearsRange } from '../rules/pel';
import { guaranteeAmount, guaranteeEstimate, type GuaranteeKind } from '../rules/financingCosts';
import { evaluateMprAmpleur } from '../rules/maprimerenov';
import { departmentOf } from '../rules/fees';
import type { Zone } from '../geo/search';
import { taeg } from './taeg';
import { resolveTarget } from './target';
import { lifetimeCostFactor, monthlyFactor, splitRemaining, type SplitOutcome } from './allocation';
import { usuryLimitPercent } from '../rules/usury';
import { compareRows, isViable } from './ratios';

/**
 * Default and maximum relative tolerance (percent) on the desired monthly payment and on the legal maximum (debt ratio
 * or payment) for plans with a deferred loan when the deferral is not smoothed (ADR-026). The user sets it, up to the
 * maximum. A product setting, not a regulatory figure.
 */
export const DEFAULT_TOLERANCE_PERCENT = 1.5;
export const MAX_TOLERANCE_PERCENT = 3;

export interface DurationRow {
  years: number;
  /** Loan aids (ptz, pel_loan...) kept in this sub-simulation: chosen automatically unless the user overrides them. */
  aids: string[];
  /**
   * Part of the amount to borrow that this term cannot carry without going over the payment limit (the desired
   * monthly payment, or the maximum debt ratio). 0 when it fits or when no limit can be worked out. The plan itself
   * always finances 100 % of the need: this is what the user has to find elsewhere (more contribution, longer term...).
   */
  shortfall: Cents;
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
  /**
   * The deferral window of the standard loans (null without one): the highest monthly payment of the project during
   * it (insurance included), the current charges counted next to it, the debt ratio of both, and the capital repaid
   * early with what the window left under the limit.
   */
  deferralWindow: {
    /** Months before moving in: the charges are paid next to the payments during them. */
    months: number;
    /** Deferral of the standard loans (null: none). */
    kind: 'partial' | 'total' | 'mixed' | null;
    deferralMonths: number;
    /** Aid loans given the deferral by presumption (the rules do not fix one): to be flagged as uncertain. */
    assumedDeferralAids: string[];
    monthly: Cents;
    charges: Cents;
    ratioPercent: number | null;
    injected: Cents;
  } | null;
  /** Every loan of this scenario with its amount, duration and monthly cost (aid loans included). */
  loans: LoanPart[];
  /** `timeline[year][i]` = monthly payment of `loans[i]` at the start of that year (0 once it is repaid). */
  timeline: Cents[][];
}
export interface LoanPart {
  id: string;
  kind: SimulationInput['loans'][number]['kind'];
  principal: Cents;
  years: number;
  ratePercent: number;
  /** Highest regular monthly payment of this loan, insurance included. */
  monthly: Cents;
  /** Deferral applied to this loan (null: none) and who set it: the rules (PTZ), the user for this loan, the project, or the loan's own input. */
  deferral: {
    kind: 'partial' | 'total';
    months: number;
    source: 'rules' | 'item' | 'project' | 'loan';
  } | null;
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
  /** The loan whose duration the compared durations replace (the longest loan whose amount is worked out), if any. */
  comparedLoanId: string | null;
  /** Loan aids used by `plan`, `aids` and `financingCosts` (rows may use others when chosen automatically per duration). */
  aidIds: string[];
  /** Per compared duration, the best sub-simulations (at most three, best first); `rows` holds the first of each. */
  options: Record<number, Option[]>;
  /** Duration chosen for the PEL loan when it is picked automatically (the best plan over the allowed durations). */
  pelAuto: { years: number } | null;
  /** Same for the Action Logement loan duration. */
  alAuto: { years: number } | null;
  /** The simulation has a deferred loan, a payment limit and loans that can be front-loaded: the option would change something. */
  smoothable: boolean;
  /** Deferral smoothing in force (ADR-019): months of the window during which the payment sits at the limit. */
  smoothing: { months: number } | null;
  /** The monthly payment the new loans must stay under (desired payment, else the maximum debt ratio); null if unknown. */
  paymentLimit: { cents: Cents; kind: 'target' | 'max_ratio' } | null;
  /** Non-blocking notices about the loan set-up (codes, translated by the UI). */
  warnings: (
    | 'split_equal'
    | 'target_unreachable'
    | 'target_above_need'
    | 'target_capped'
    | 'shares_over_100'
    | 'ptz_shortened'
    | 'guarantee_on_surplus'
  )[];
  /** Guarantee, application and brokerage fees: part of the financing need (SPEC 5.1), not of the project cost. */
  financingCosts: FinancingCosts;
}

/**
 * Restricts, for one compared duration, the loans that share the amount to borrow (an alternative plan for that
 * duration, ADR-023). A view choice: it is never persisted.
 */
export interface Variant {
  years: number;
  loanIds: string[];
}
interface ComputeCtx {
  zone?: Zone | null;
  variant?: Variant;
}

/** Pure: everything derived from inputs + rules + reference date (ADR-016). Nothing here is ever persisted. */
/** `ctx.zone`: zone of the commune from the reference data; a manual override on the simulation takes precedence. */
function computeOnce(sim: SimulationInput, date: string, ctx: ComputeCtx = {}): Computation {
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
  // A loan of the same kind typed by hand already is that aid: it is never added a second time.
  const manualAidKind: Record<string, SimulationInput['loans'][number]['kind']> = {
    ptz: 'ptz',
    al_pret_accession: 'action_logement',
    pel_loan: 'pel',
    eco_ptz: 'eco_ptz',
  };
  const hasManual = (aidId: string) =>
    sim.loans.some(
      (l) => l.kind === manualAidKind[aidId] && (l.amountMode === 'remaining' || (l.amountCents ?? 0) > 0),
    );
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
  const pelAmount =
    chosen('pel_loan') && !hasManual('pel_loan') && pel.eligible === true && pel.amount ? pel.amount : 0;
  const ptzAmount =
    chosen('ptz') && !hasManual('ptz') && ptz.eligible === true && ptz.amount ? ptz.amount : 0;
  // A hand-entered Action Logement loan is the same aid: it is not 'other support' for the computed one.
  const manualAl = sim.loans.some((l) => l.kind === 'action_logement' && (l.amountCents ?? 0) > 0);
  const userFixed = sim.loans
    .filter((l) => l.amountMode === 'fixed' && l.kind !== 'action_logement')
    .reduce((acc, l) => acc + (l.amountCents ?? 0), 0);
  // Action Logement: total cost = project cost (price + works + fees); other support = other loans and aids, contribution excluded.
  const al = evaluateActionLogementAccession({
    ...(sim.alYears !== undefined ? { years: sim.alYears } : {}),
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
  const aids = [ptz, alResult, pel, alWorks, eco, mpr].map((a) =>
    a.id !== 'al_pret_accession' && chosen(a.id) && hasManual(a.id) && a.eligible === true
      ? { ...a, reasons: [...a.reasons, { code: 'common.manual_loan_present' }] }
      : a,
  );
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
  const usedAids = aids
    .filter(
      (a) =>
        chosen(a.id) &&
        a.eligible === true &&
        a.amount &&
        (a.loan || a.repaidAfterWorks) &&
        !(manualAidKind[a.id] && hasManual(a.id)),
    )
    .map((a) => a.id);
  const aidKind: Record<string, SimulationInput['loans'][number]['kind']> = {
    ptz: 'ptz',
    al_pret_accession: 'action_logement',
    pel_loan: 'pel',
    eco_ptz: 'eco_ptz',
  };
  const aidLoans: SimulationInput['loans'] = aids
    .filter(
      (a) =>
        chosen(a.id) &&
        a.eligible === true &&
        a.amount &&
        a.loan &&
        !(manualAidKind[a.id] && hasManual(a.id)),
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
  // Aid loans for which a deferral is possible but not fixed by the rules (unverified, ADR-029).
  const optionalDeferralIds = new Set(
    aids.filter((a) => a.loan?.optionalDeferral === true).map((a) => `aid:${a.id}`),
  );
  // Deferral of the standard loans (ADR-027): every bank loan without a deferral of its own gets the project's one.
  const bd = activeBankDeferral(sim);
  const bdLoanIds = new Set<string>();
  const bdAidIds = new Set<string>();
  // Deferral given by the project or by the user to an item (not the ones of the loan itself nor of the rules).
  const bdApplied = new Map<string, { kind: 'partial' | 'total'; months: number }>();
  const deferralSource = new Map<string, 'rules' | 'item' | 'project' | 'loan'>();
  const loans: SimulationInput['loans'] = [...sim.loans, ...aidLoans].map((l) => {
    const settable = optionalDeferralIds.has(l.id) || l.kind === 'bank';
    const item = settable ? bd?.items?.[l.id] : undefined;
    const give = (kind: 'partial' | 'total', months: number, source: 'item' | 'project') => {
      const applied = { kind, months: Math.min(months, l.years * 12 - 1) };
      (optionalDeferralIds.has(l.id) ? bdAidIds : bdLoanIds).add(l.id);
      bdApplied.set(l.id, applied);
      deferralSource.set(l.id, source);
      return { ...l, deferral: applied };
    };
    if (item) {
      if (item.kind === 'none') {
        const { deferral: _own, ...rest } = l;
        void _own;
        return rest;
      }
      return give(item.kind, item.months ?? bd?.months ?? bd?.delayMonths ?? 12, 'item');
    }
    if (l.deferral) {
      deferralSource.set(l.id, l.id.startsWith('aid:') && !optionalDeferralIds.has(l.id) ? 'rules' : 'loan');
      return l;
    }
    if (!bd?.kind || !bd.months || !settable) return l;
    return give(bd.kind, bd.months, 'project');
  });
  const fixed = loans.filter((l) => l.amountMode === 'fixed').map((l) => cents(l.amountCents ?? 0));
  // Financing costs depend on the bank capital, which depends on the remaining to finance, which depends on the
  // financing costs: iterate to the (integer) fixed point. The rate is < 100 %, so it converges in a few steps.
  const gKind: GuaranteeKind | null = sim.guaranteeKind ?? null;
  const gEstimate = gKind ? guaranteeEstimate(gKind, date) : null;
  const applicationFee = cents(sim.applicationFeeCents ?? 0);
  const brokerFee = cents(sim.brokerFeeCents ?? 0);
  const manualGuarantee = sim.guaranteeOverrideCents !== undefined && sim.guaranteeOverrideCents > 0;

  // Several loans on "remaining to finance" share that amount (ADR-018). One loan takes all of it (and its
  // duration is then compared over the compared durations, as before).
  const remainingLoans = loans.filter((l) => l.amountMode === 'remaining');
  const shareLoans = loans.filter((l) => l.amountMode === 'share');
  const splitMode = remainingLoans.length >= 2;
  // Loans whose amount is worked out by the engine. The compared durations apply to the longest of them (it keeps
  // its own rate); the others keep their duration.
  const variable = [...remainingLoans, ...shareLoans];
  const variableIds = new Set(variable.map((l) => l.id));
  const varyId = variable.length > 0 ? variable.reduce((a, b) => (b.years > a.years ? b : a)).id : null;
  const yearsOf = (l: SimulationInput['loans'][number], y: number) =>
    l.id === varyId && y > 0 ? y : l.years;
  const sharePercentTotal = shareLoans.reduce((a, l) => a + (l.sharePercent ?? 0), 0);
  const income = sim.netMonthlyIncomeCents ?? 0;
  const debt = sim.existingMonthlyDebtCents ?? 0;
  const hcsf = hcsfLimits(date, sim.acquisition !== 'existing');
  // The desired monthly payment of the project can never exceed the maximum debt ratio.
  const target = resolveTarget(sim.targetMonthly, income, debt, hcsf?.maxDebtRatioPercent ?? null);
  const targetCents = target.cents;
  const targetCapped = target.capped;
  // Smoothing of deferred loans (ADR-019): while a fixed loan (PTZ...) is deferred, the amount-to-borrow bank loans
  // are repaid faster so that the whole monthly payment stays at the limit; their instalment then falls once the
  // deferred loan starts to be repaid. Months of the window = longest deferral among the fixed loans.
  const smoothLimit = targetCents ?? target.capCents;
  const smoothMonths = Math.max(
    0,
    ...loans
      .filter((l) => l.amountMode === 'fixed' && (l.amountCents ?? 0) > 0)
      .map((l) => l.deferral?.months ?? 0),
  );
  const smoothActive = sim.smoothDeferral === true && smoothLimit !== null && smoothMonths > 0;
  // A deferred loan makes the payment rise when it starts to be repaid: for such plans the desired payment and the
  // legal maximum are respected within a tolerance (relative, set by the user), smoothed or not.
  // The deferral window of the standard loans, and the current charges paid during it (rent...).
  const bdMonths = Math.max(0, ...[...bdApplied.values()].map((v) => v.months));
  // Months before the user moves in (the current charges are paid next to the payments); at least the deferral.
  const delayMonths = bd ? Math.max(bd.delayMonths ?? 0, bdMonths) : 0;
  const chargesCounted = bd && bd.countCharges !== false ? (bd.currentChargesCents ?? 0) : 0;
  const deferMonths = Math.max(smoothMonths, bdMonths, delayMonths);
  // The surplus of the window repays the deferred loans early; it follows the smoothing switch.
  const injectActive =
    sim.smoothDeferral === true && bdMonths > 0 && (targetCents ?? target.capCents) !== null;
  const nonLinear = smoothActive || injectActive;
  const chargeFlow = (flow: number[]) => flow.map((v, k) => (k < delayMonths ? v + chargesCounted : v));
  const tolerance =
    deferMonths > 0
      ? Math.min(MAX_TOLERANCE_PERCENT, Math.max(0, sim.tolerancePercent ?? DEFAULT_TOLERANCE_PERCENT)) / 100
      : 0;
  // The desired payment is tolerated, but never above the legal maximum itself tolerated.
  const splitCap =
    targetCents === null
      ? null
      : Math.min(
          Math.floor(targetCents * (1 + tolerance)),
          target.capCents === null ? Infinity : Math.floor(target.capCents * (1 + tolerance)),
        );
  // Smoothing levels the payment at the tolerated limit too.
  const smoothCeiling =
    splitCap ?? (target.capCents === null ? null : Math.floor(target.capCents * (1 + tolerance)));
  const factorsFor = (y: number) =>
    new Map(
      remainingLoans.map((l) => [
        l.id,
        {
          factor: monthlyFactor({
            months: yearsOf(l, y) * 12,
            annualRatePercent: l.annualRatePercent,
            insuranceRatePercent: l.insuranceRatePercent ?? 0,
            ...(l.deferral ? { deferral: l.deferral } : {}),
          }),
          cost: lifetimeCostFactor({
            months: yearsOf(l, y) * 12,
            annualRatePercent: l.annualRatePercent,
            insuranceRatePercent: l.insuranceRatePercent ?? 0,
            ...(l.deferral ? { deferral: l.deferral } : {}),
          }),
        },
      ]),
    );
  type Split = { amounts: Map<string, Cents>; outcome: SplitOutcome; uncovered: Cents };
  const allocate = (remaining: Cents, splitTarget: number | null, y = 0, only?: string[]): Split => {
    const amounts = new Map<string, Cents>();
    // Share loans first (a share of what is left to borrow), never more than what is left.
    let left: number = remaining;
    for (const l of shareLoans) {
      const part = Math.min(left, Math.round((remaining * (l.sharePercent ?? 0)) / 100));
      amounts.set(l.id, cents(part));
      left -= part;
    }
    if (remainingLoans.length === 0) return { amounts, outcome: 'equal', uncovered: cents(left) };
    if (!splitMode) {
      amounts.set(remainingLoans[0]!.id, cents(left));
      return { amounts, outcome: 'equal', uncovered: cents(0) };
    }
    const f = factorsFor(y);
    const restricted = only ? remainingLoans.filter((l) => only.includes(l.id)) : [];
    const r = splitRemaining(
      cents(left),
      (restricted.length > 0 ? restricted : remainingLoans).map((l) => ({
        id: l.id,
        factor: f.get(l.id)!.factor,
        cost: f.get(l.id)!.cost,
      })),
      splitTarget,
    );
    r.amounts.forEach((v, k) => amounts.set(k, v));
    return { amounts, outcome: r.outcome, uncovered: cents(0) };
  };
  const bankCapital = (alloc: Map<string, Cents>): Cents =>
    cents(
      loans.reduce(
        (total, l) =>
          l.kind !== 'bank'
            ? total
            : total + (l.amountMode === 'fixed' ? (l.amountCents ?? 0) : (alloc.get(l.id) ?? 0)),
        0,
      ),
    );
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
  const solve = (splitTarget: number | null) => {
    let costs = cents(applicationFee + brokerFee + (manualGuarantee ? sim.guaranteeOverrideCents! : 0));
    let plan = planWith(costs);
    let split = allocate(plan.remainingToFinance, splitTarget);
    for (let k = 0; k < 50; k++) {
      const next = cents(applicationFee + brokerFee + guaranteeFor(bankCapital(split.amounts)));
      if (next === costs) break;
      costs = next;
      plan = planWith(costs);
      split = allocate(plan.remainingToFinance, splitTarget);
    }
    return { costs, plan, split };
  };

  // The same schedule is asked for many times (split corrections, rows, shortfall search): compute it once.
  const scheduleCache = new Map<string, Amortization>();
  const amortizeCached = (terms: LoanTerms): Amortization => {
    const key = JSON.stringify(terms);
    let a = scheduleCache.get(key);
    if (!a) {
      a = amortize(terms);
      scheduleCache.set(key, a);
    }
    return a;
  };

  // Schedules of every loan for one compared duration `y` (0 = each loan keeps its own duration).
  type Part = {
    id: string;
    kind: SimulationInput['loans'][number]['kind'];
    ratePercent: number;
    principal: Cents;
    a: Amortization;
    terms: LoanTerms;
    bank: boolean;
    /** Bank loan carrying the project's deferral (ADR-027). */
    deferredBank: boolean;
    years: number;
    /** Term of the loan as the rules set it, when the other loans force it to be shorter (PTZ). */
    shortenedFrom?: number;
  };
  const partsFor = (alloc: Map<string, Cents>, y: number): Part[] => {
    const parts: Part[] = [];
    const used = loans
      .map((l) => ({
        l,
        principal: l.amountMode === 'fixed' ? cents(l.amountCents ?? 0) : (alloc.get(l.id) ?? cents(0)),
      }))
      .filter((x) => x.principal > 0);
    for (const { l, principal } of used) {
      // PTZ: the repayment period cannot exceed the longest of the other loans (ANIL, offers from 2025-04-01).
      // It costs nothing (0 %), so the longest term the rules allow is also the one with the lowest monthly payment.
      const deferralYears = l.deferral ? l.deferral.months / 12 : 0;
      const longestOther = Math.max(0, ...used.filter((x) => x.l !== l).map((x) => yearsOf(x.l, y)));
      const capped = l.id === 'aid:ptz' && longestOther > 0 && l.years - deferralYears > longestOther;
      const termYears = capped ? deferralYears + longestOther : yearsOf(l, y);
      const months = termYears * 12;
      const terms: LoanTerms = {
        principal,
        months,
        annualRatePercent: l.annualRatePercent,
        insuranceRatePercent: l.insuranceRatePercent ?? 0,
        ...(l.deferral ? { deferral: l.deferral } : {}),
      };
      parts.push({
        ...(capped ? { shortenedFrom: l.years } : {}),
        id: l.id,
        kind: l.kind,
        ratePercent: l.annualRatePercent,
        principal,
        bank: l.kind === 'bank',
        deferredBank: bdLoanIds.has(l.id),
        years: months / 12,
        terms,
        a: amortizeCached(terms),
      });
    }
    if (smoothActive) smooth(parts);
    if (injectActive) inject(parts);
    return parts;
  };
  /** Front-loads the amount-to-borrow bank loans during the deferral window (mutates the parts of one plan). */
  const smooth = (parts: Part[]) => {
    const targets = parts.filter((p) => p.bank && !p.deferredBank && variableIds.has(p.id));
    if (targets.length === 0 || smoothCeiling === null) return;
    const fixedParts = parts.filter((p) => !targets.includes(p));
    const boosts = targets.map(() => [] as number[]);
    for (let k = 0; k < smoothMonths; k++) {
      const others = fixedParts.reduce((acc, p) => {
        const row = p.a.schedule[k];
        return acc + (row ? row.payment + row.insurance : 0);
      }, 0);
      const rows = targets.map((p) => p.a.schedule[k]);
      const natural = rows.reduce((acc, r) => acc + (r ? r.payment : 0), 0);
      const insurance = rows.reduce((acc, r) => acc + (r ? r.insurance : 0), 0);
      const room = Math.floor(smoothCeiling - postWorksMonthly - others - insurance);
      targets.forEach((_, i) => {
        const r = rows[i];
        boosts[i]!.push(r && natural > 0 && room > natural ? Math.floor((room * r.payment) / natural) : 0);
      });
    }
    targets.forEach((p, i) => {
      if (boosts[i]!.some((b) => b > 0)) p.a = amortizeCached({ ...p.terms, boost: boosts[i]! });
    });
  };
  /** Repays the deferred standard loans early with what the deferral window leaves under the limit (ADR-027). */
  const inject = (parts: Part[]) => {
    const targets = parts.filter((p) => p.deferredBank);
    if (targets.length === 0 || smoothCeiling === null) return;
    const others = parts.filter((p) => !targets.includes(p));
    const principal = targets.reduce((acc, p) => acc + p.principal, 0);
    const extras = targets.map(() => [] as number[]);
    for (let k = 0; k < bdMonths; k++) {
      const flow = (p: Part) => {
        const row = p.a.schedule[k];
        return row ? row.payment + row.insurance : 0;
      };
      const room = Math.floor(
        smoothCeiling -
          postWorksMonthly -
          (k < delayMonths ? chargesCounted : 0) -
          others.reduce((a, p) => a + flow(p), 0) -
          targets.reduce((a, p) => a + flow(p), 0),
      );
      targets.forEach((p, i) => extras[i]!.push(room > 0 ? Math.floor((room * p.principal) / principal) : 0));
    }
    targets.forEach((p, i) => {
      if (extras[i]!.some((e) => e > 0)) p.a = amortizeCached({ ...p.terms, deferralBoost: extras[i]! });
    });
  };
  // Regular monthly flow: the final instalment of each loan absorbs accumulated rounding and is not a real peak.
  const regularFlow = (parts: Part[]) => {
    const longest = Math.max(0, ...parts.map((p) => p.a.schedule.length));
    return Array.from({ length: longest }, (_, k) =>
      parts.reduce((acc, p) => {
        const row = p.a.schedule[k];
        if (!row) return acc;
        const pay = k === p.a.schedule.length - 1 ? Math.min(row.payment, p.a.monthlyPayment) : row.payment;
        return acc + pay + row.insurance;
      }, 0),
    );
  };

  // Target for the split loans = desired total minus what the other loans (and the works loan) already cost.
  // The first guess adds the others' exact peak; then the exact peak of the whole plan corrects it (few passes).
  const tune = <T extends { split: Split }>(y: number, run: (t: number | null) => T): T => {
    let t: number | null = null;
    if (splitMode && targetCents !== null) {
      t = splitCap! - postWorksMonthly - Math.max(0, ...regularFlow(partsFor(new Map(), y)));
    }
    let res = run(t);
    if (splitMode && targetCents !== null) {
      // Correct the split until the peak sits at most one cent under the target, never above it (the cap is strict).
      for (let pass = 0; pass < 12 && res.split.outcome === 'exact'; pass++) {
        const flow = regularFlow(partsFor(res.split.amounts, y));
        // With smoothing the window sits at the limit by construction: what counts is the peak once it is over.
        const achieved = Math.max(0, ...(nonLinear ? flow.slice(deferMonths) : flow)) + postWorksMonthly;
        const delta = splitCap! - achieved;
        if (delta >= 0 && delta <= 1) break;
        t = (t ?? 0) + (delta > 1 ? delta - 1 : delta);
        res = run(t);
      }
    }
    return res;
  };
  const solved = tune(0, (t) => solve(t));
  const { costs, plan } = solved;
  const guaranteeBase = bankCapital(solved.split.amounts);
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
  const years = sim.comparedYears ?? DEFAULT_COMPARED_YEARS;
  const hasVariable = variable.length > 0;
  // With several loans to size, the plan as the user entered it (its longest loan keeps its term) is a row too.
  const enteredYears = variable.find((l) => l.id === varyId)?.years;
  const compared =
    hasVariable && (variable.length >= 2 || shareLoans.length > 0) && enteredYears !== undefined
      ? [...new Set([...years, enteredYears])].sort((a, b) => a - b)
      : years;
  const limitCents = targetCents ?? target.capCents;
  const paymentLimit: Computation['paymentLimit'] =
    limitCents === null
      ? null
      : { cents: cents(limitCents), kind: targetCents !== null ? 'target' : 'max_ratio' };
  const rows: DurationRow[] = [];
  if (plan.remainingToFinance > 0 || loans.some((l) => (l.amountCents ?? 0) > 0)) {
    for (const y of hasVariable ? compared : [0]) {
      // Each compared duration gets its own split (the rates and terms change what each loan costs per month).
      const split =
        y === 0 || !splitMode
          ? solved.split
          : tune(y, (t) => ({
              split: allocate(
                plan.remainingToFinance,
                t,
                y,
                ctx.variant?.years === y ? ctx.variant.loanIds : undefined,
              ),
            })).split;
      const parts = partsFor(split.amounts, y);
      if (parts.length === 0) continue;
      const longest = Math.max(...parts.map((p) => p.a.schedule.length));
      const outflows = Array.from({ length: longest }, (_, k) =>
        parts.reduce(
          (s, p) => s + (p.a.schedule[k] ? p.a.schedule[k]!.payment + p.a.schedule[k]!.insurance : 0),
          0,
        ),
      );
      const regular = regularFlow(parts);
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
      const rowYears = y || Math.max(...parts.map((p) => p.years));
      // Share of the borrowed amount that fits under the limit. Payments of the amount-to-borrow loans are
      // proportional to their principal, so month by month: fixed part + s x variable part <= limit.
      let shortfall = 0;
      if (paymentLimit !== null) {
        const room = Math.floor(paymentLimit.cents * (1 + tolerance)) - postWorksMonthly;
        let s = 1;
        if (nonLinear) {
          // Smoothed payments are not proportional to the principal: look for the share that fits by bisection.
          const fits = (share: number) => {
            const scaled = new Map(split.amounts);
            variable.forEach((l) =>
              scaled.set(l.id, cents(Math.floor((split.amounts.get(l.id) ?? 0) * share))),
            );
            return Math.max(0, ...chargeFlow(regularFlow(partsFor(scaled, y)))) <= room;
          };
          if (!fits(1)) {
            let lo = 0;
            let hi = 1;
            for (let i = 0; i < 14; i++) {
              const mid = (lo + hi) / 2;
              if (fits(mid)) lo = mid;
              else hi = mid;
            }
            s = lo;
          }
        } else {
          const flowFixed = chargeFlow(regularFlow(partsFor(new Map(), y)));
          const flowFull = regularFlow(parts);
          for (let k = 0; k < flowFull.length; k++) {
            const fixedK = flowFixed[k] ?? 0;
            const varK = flowFull[k]! - fixedK;
            if (varK > 0) s = Math.min(s, (room - fixedK) / varK);
            else if (fixedK > room) s = 0;
          }
          s = Math.max(0, s);
        }
        if (s < 1) {
          const borrowedVar = sum(variable.map((l) => split.amounts.get(l.id) ?? cents(0)));
          shortfall = Math.round(borrowedVar * (1 - s));
        }
      }
      const windowMonthly = delayMonths > 0 ? Math.max(0, ...regular.slice(0, delayMonths)) : 0;
      const appliedKinds = new Set([...bdApplied.values()].map((v) => v.kind));
      const windowKind: 'partial' | 'total' | 'mixed' | null =
        appliedKinds.size === 0 ? null : appliedKinds.size > 1 ? 'mixed' : [...appliedKinds][0]!;
      const windowInfo: DurationRow['deferralWindow'] =
        bd && delayMonths > 0
          ? {
              months: delayMonths,
              kind: windowKind,
              deferralMonths: bdMonths,
              assumedDeferralAids: [...bdAidIds],
              monthly: cents(windowMonthly),
              charges: cents(chargesCounted),
              ratioPercent:
                income && income > 0
                  ? debtRatioPercent({
                      newMonthlyPayments: cents(windowMonthly + chargesCounted),
                      existingMonthlyDebt: cents(sim.existingMonthlyDebtCents ?? 0),
                      netMonthlyIncome: cents(income),
                    })
                  : null,
              injected: cents(
                parts
                  .filter((p) => p.deferredBank)
                  .reduce(
                    (acc, p) => acc + p.a.schedule.slice(0, bdMonths).reduce((a, r) => a + r.principal, 0),
                    0,
                  ),
              ),
            }
          : null;
      rows.push({
        years: rowYears,
        aids: usedAids,
        shortfall: cents(shortfall),
        // Constant annuities, except under smoothing where they are not paid as such: the largest payment then.
        monthlyWithoutInsurance: nonLinear
          ? cents(
              Math.max(
                0,
                ...Array.from({ length: longest }, (_, k) =>
                  parts.reduce((acc, p) => {
                    const r = p.a.schedule[k];
                    if (!r) return acc;
                    return (
                      acc +
                      (k === p.a.schedule.length - 1 ? Math.min(r.payment, p.a.monthlyPayment) : r.payment)
                    );
                  }, 0),
                ),
              ),
            )
          : sum(parts.map((p) => p.a.monthlyPayment)),
        monthlyWithInsurance: cents(outflows[0] ?? 0),
        peakMonthlyWithInsurance: peak,
        postWorksMonthly,
        totalInterest: interest,
        totalInsurance: insurance,
        creditCost: cents(interest + insurance + upfrontTaegCosts),
        taegPercent: taeg(cents(borrowed - upfrontTaegCosts), outflows),
        usuryRatePercent: usuryRate,
        loans: parts.map((p) => ({
          id: p.id,
          kind: p.kind,
          principal: p.principal,
          years: p.years,
          ratePercent: p.ratePercent,
          monthly: cents(Math.max(0, ...regularFlow([p]))),
          deferral:
            p.terms.deferral && p.terms.deferral.kind !== 'none'
              ? {
                  kind: p.terms.deferral.kind,
                  months: p.terms.deferral.months,
                  source: deferralSource.get(p.id) ?? 'loan',
                }
              : null,
        })),
        // Monthly payment (insurance included) of every loan at the start of each year: shows when a loan ends.
        timeline: Array.from({ length: Math.ceil(longest / 12) }, (_, yr) =>
          parts.map((p) => {
            const row = p.a.schedule[yr * 12];
            return cents(row ? row.payment + row.insurance : 0);
          }),
        ),
        deferralWindow: windowInfo,
        ...(() => {
          const h = household(sim, cents(peak + postWorksMonthly), rowYears, date, tolerance);
          if (windowInfo?.ratioPercent != null && hcsfLimits(date, sim.acquisition !== 'existing')) {
            const lim = hcsfLimits(date, sim.acquisition !== 'existing')!.maxDebtRatioPercent;
            if (windowInfo.ratioPercent > lim * (1 + tolerance))
              h.alerts = [
                ...h.alerts,
                { code: 'deferral_ratio' as const, value: windowInfo.ratioPercent, limit: lim },
              ];
          }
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
    uncoveredNeed: solved.split.uncovered,
    comparedLoanId: varyId,
    aidIds: usedAids,
    options: {},
    pelAuto: null,
    alAuto: null,
    smoothable: deferMonths > 0 && smoothLimit !== null && variable.some((l) => l.kind === 'bank'),
    smoothing: nonLinear ? { months: deferMonths } : null,
    paymentLimit,
    warnings: [
      // Several "remaining" loans without a target: the amount is shared equally.
      ...(splitMode && targetCents === null ? (['split_equal'] as const) : []),
      // The desired payment is outside what the loans can produce: the closest split is used.
      ...(splitMode && solved.split.outcome === 'below_range' ? (['target_unreachable'] as const) : []),
      // The desired payment is more than the project needs: everything is placed on the cheapest loan.
      ...(splitMode && solved.split.outcome === 'above_range' ? (['target_above_need'] as const) : []),
      // The shares typed add up to more than the amount to borrow: the last ones are cut.
      ...(sharePercentTotal > 100 ? (['shares_over_100'] as const) : []),
      // The PTZ repayment period is cut to the longest of the other loans (as entered).
      ...(partsFor(solved.split.amounts, 0).some((p) => p.shortenedFrom !== undefined)
        ? (['ptz_shortened'] as const)
        : []),
      // The desired payment was above the maximum debt ratio.
      ...(targetCapped ? (['target_capped'] as const) : []),
      // The guarantee is charged on the whole bank capital, even when fixed loans and aids exceed the need.
      ...(plan.surplus > 0 && guaranteeBase > 0 ? (['guarantee_on_surplus'] as const) : []),
    ],
  };
}

function household(sim: SimulationInput, monthly: Cents, years: number, date: string, tolerance: number) {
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
    alerts: limits ? alerts(ratio, years, { ...limits, tolerance }) : [],
  };
}

/**
 * Plan quality of a computation, lower is better: first the capital that does not fit under the payment limit (the
 * limit must hold every year), then what the credit costs. Taken on the best compared duration.
 */
function planScore(c: Computation): [number, number] {
  return c.rows.reduce<[number, number]>(
    (best, r) => {
      const s: [number, number] = [r.shortfall, r.creditCost];
      return s[0] < best[0] || (s[0] === best[0] && s[1] < best[1]) ? s : best;
    },
    [Infinity, Infinity],
  );
}

/**
 * Pure entry point. With `pelYearsAuto` the PEL loan duration is the allowed one that gives the best plan: its total
 * interest is fixed by the acquired rights, so a shorter term lends more at the same interest, at a higher payment.
 */
function searchFixed(
  sim: SimulationInput,
  date: string,
  fullCtx: ComputeCtx = {},
): { c: Computation; sim: SimulationInput } {
  // The automatic durations are searched on the plan as the engine sizes it; a chosen alternative is applied after.
  const { variant, ...ctx } = fullCtx;
  // With the automatic PEL duration, the typed one is not needed: start from the longest allowed to test eligibility.
  const pelRange0 = pelYearsRange(date);
  const withYears =
    sim.pelYearsAuto && sim.pelYears === undefined && pelRange0 ? { ...sim, pelYears: pelRange0.max } : sim;
  const first = computeOnce(withYears, date, ctx);
  const chosen = (id: string) => sim.selectedAids === undefined || sim.selectedAids.includes(id);
  const eligible = (c: Computation, id: string) => c.aids.find((a) => a.id === id)?.eligible === true;
  // Searches one duration at a time (PEL first, then Action Logement given the PEL): a joint search would be 14 x 25 plans.
  const search = (
    from: Computation,
    s0: SimulationInput,
    id: string,
    range: { min: number; max: number },
    key: 'pelYears' | 'alYears',
  ) => {
    let best: { years: number; c: Computation; score: [number, number] } | null = null;
    // Candidates are judged on the compared duration that was best so far (cheap), the winner is then computed in full.
    const bestRow = from.rows.reduce<DurationRow | null>(
      (b, r) =>
        !b || r.shortfall < b.shortfall || (r.shortfall === b.shortfall && r.creditCost < b.creditCost)
          ? r
          : b,
      null,
    );
    const quick = bestRow ? { comparedYears: [bestRow.years] } : {};
    for (let y = range.max; y >= range.min; y--) {
      const c = computeOnce({ ...s0, ...quick, [key]: y }, date, ctx);
      if (!eligible(c, id)) continue;
      const score = planScore(c);
      // Longer terms are tried first and a tie keeps them: the lowest payment.
      if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && score[1] < best.score[1]))
        best = { years: y, c, score };
    }
    if (!best) return { years: null, c: from, sim: s0 };
    const chosenSim = { ...s0, [key]: best.years };
    return { years: best.years, c: computeOnce(chosenSim, date, ctx), sim: chosenSim };
  };
  let out = first;
  let cur = withYears;
  let pelAuto: Computation['pelAuto'] = null;
  let alAuto: Computation['alAuto'] = null;
  const pelRange = pelYearsRange(date);
  if (sim.pelYearsAuto && pelRange && chosen('pel_loan') && eligible(first, 'pel_loan')) {
    const r = search(out, cur, 'pel_loan', pelRange, 'pelYears');
    out = r.c;
    cur = r.sim;
    if (r.years !== null) pelAuto = { years: r.years };
  }
  const alMax = alMaxYears(date);
  if (sim.alYearsAuto && alMax && chosen('al_pret_accession') && eligible(first, 'al_pret_accession')) {
    const r = search(out, cur, 'al_pret_accession', { min: 1, max: alMax }, 'alYears');
    out = r.c;
    cur = r.sim;
    if (r.years !== null) alAuto = { years: r.years };
  }
  if (variant) out = computeOnce(cur, date, fullCtx);
  return { c: { ...out, pelAuto, alAuto }, sim: cur };
}

const isLoanAid = (a: { loan?: unknown; repaidAfterWorks?: unknown }) =>
  a.loan !== undefined || a.repaidAfterWorks !== undefined;
const MANUAL_AID_KIND: Record<string, SimulationInput['loans'][number]['kind']> = {
  ptz: 'ptz',
  al_pret_accession: 'action_logement',
  pel_loan: 'pel',
  eco_ptz: 'eco_ptz',
};
/** Loan aids that apply and could be left out: each one is a switch of the automatic choice. */
function optionalAids(c: Computation, sim: SimulationInput): string[] {
  return c.aids
    .filter(
      (a) =>
        isLoanAid(a) &&
        a.eligible === true &&
        (a.amount ?? 0) > 0 &&
        !sim.loans.some(
          (l) =>
            l.kind === MANUAL_AID_KIND[a.id] && (l.amountMode === 'remaining' || (l.amountCents ?? 0) > 0),
        ),
    )
    .map((a) => a.id);
}
/** The explicit list of aids for a sub-simulation: grants as they are, loan aids as given. */
export function selectedAidsFor(c: Computation, loanAidIds: readonly string[]): string[] {
  return [...c.aids.filter((a) => !isLoanAid(a)).map((a) => a.id), ...loanAidIds];
}
const powerset = <T>(xs: readonly T[]): T[][] =>
  xs.reduce<T[][]>((acc, x) => [...acc, ...acc.map((s) => [...s, x])], [[]]);

/**
 * One sub-simulation of a compared duration (ADR-025): which loan aids are kept, how long the automatic PEL / Action
 * Logement loans last and how the amount to borrow is shared between the typed loans.
 */
export interface Option {
  /** Typed loans that receive the amount to borrow (one alone, or two mixed up to the payment limit); empty = unrestricted. */
  loanIds: string[];
  /** Loan aids kept (ptz, pel_loan...). */
  aids: string[];
  /** The simulation that describes it: explicit aids, automatic durations pinned. Compute it with `variantOf(option)`. */
  sim: SimulationInput;
  row: DurationRow;
  /** Respects the payment limit and every alert limit. */
  viable: boolean;
}
/** Context that makes the engine share the amount the way the option does. */
export const variantOf = (o: Option, years: number): Variant | undefined =>
  o.loanIds.length > 0 ? { years, loanIds: o.loanIds } : undefined;

/** Values tried for an automatic duration: both ends and about every fourth year in between. */
const durationGrid = (min: number, max: number): number[] => {
  const out = new Set<number>([min, max]);
  for (let y = min; y <= max; y += 4) out.add(y);
  return [...out].sort((a, b) => b - a);
};

/**
 * Pure entry point (ADR-025). Without an explicit list of aids, every compared duration is explored once and
 * completely: every combination of loan aids (PTZ, Action Logement, PEL...), several durations of the automatic PEL
 * and Action Logement loans, and the amount to borrow placed on one typed loan or on two of them mixed up to the
 * payment limit. The three best sub-simulations of each duration are kept (viable ones first, the cheapest credit
 * first, then the ones closest to the limits); the best one is the row of the comparison table. An explicit list of
 * aids (a sub-simulation being described) is computed as it is.
 */
function searchPlan(
  sim: SimulationInput,
  date: string,
  fullCtx: ComputeCtx = {},
): { c: Computation; sim: SimulationInput } {
  if (sim.selectedAids !== undefined) return searchFixed(sim, date, fullCtx);
  const { variant: _unused, ...ctx } = fullCtx;
  void _unused;
  const pelRange = sim.pelYearsAuto ? pelYearsRange(date) : null;
  const alMax = sim.alYearsAuto ? alMaxYears(date) : null;
  // Automatic durations start from the longest allowed (it also tells whether the aid applies at all).
  const start: SimulationInput = {
    ...sim,
    ...(pelRange ? { pelYears: pelRange.max } : {}),
    ...(alMax ? { alYears: alMax } : {}),
  };
  const all = computeOnce(start, date, ctx);
  const optional = optionalAids(all, sim);
  const loanIds = start.loans.filter((l) => l.amountMode === 'remaining').map((l) => l.id);
  const loanSubsets: string[][] =
    loanIds.length >= 2
      ? [...loanIds.map((a) => [a]), ...loanIds.flatMap((a, i) => loanIds.slice(i + 1).map((b) => [a, b]))]
      : [];
  const compared = sim.comparedYears;
  // Automatic deferral of the standard loans (ADR-028): the user's loans start before the move-in and no deferral
  // was chosen. Candidates: no deferral, a partial or a total one over the months before the move-in.
  const bdIn = activeBankDeferral(sim);
  const delay = bdIn ? (bdIn.delayMonths ?? bdIn.months ?? 0) : 0;
  const autoDeferral = bdIn !== undefined && bdIn.kind === undefined && delay > 0;
  const deferralCandidates: SimulationInput['bankDeferral'][] = autoDeferral
    ? [
        bdIn,
        { ...bdIn, delayMonths: delay, kind: 'partial', months: delay },
        { ...bdIn, delayMonths: delay, kind: 'total', months: delay },
      ]
    : [bdIn];
  type Cand = {
    sets: string[];
    pel: number | null;
    al: number | null;
    loanIds: string[];
    bd: SimulationInput['bankDeferral'];
    row: DurationRow;
  };
  const pool = new Map<number, Map<string, Cand>>();
  const sig = (c: Cand) =>
    JSON.stringify([
      c.row.loans.map((l) => [l.id, l.principal, l.years, l.deferral?.kind ?? null, l.deferral?.months ?? 0]),
      c.row.aids,
    ]);
  const add = (c: Cand) => {
    const m = pool.get(c.row.years) ?? new Map<string, Cand>();
    pool.set(c.row.years, m);
    if (!m.has(sig(c))) m.set(sig(c), c);
  };
  const pin = (
    S: string[],
    pel: number | null,
    al: number | null,
    bd: SimulationInput['bankDeferral'],
  ): SimulationInput => ({
    ...start,
    ...(bd ? { bankDeferral: bd } : {}),
    selectedAids: selectedAidsFor(all, S),
    pelYearsAuto: false,
    alYearsAuto: false,
    ...(pel !== null && S.includes('pel_loan') ? { pelYears: pel } : {}),
    ...(al !== null && S.includes('al_pret_accession') ? { alYears: al } : {}),
  });
  const defaultPel = pelRange ? pelRange.max : null;
  const defaultAl = alMax ?? null;
  const one = (
    S: string[],
    pel: number | null,
    al: number | null,
    y: number,
    only: string[] | undefined,
    bd: SimulationInput['bankDeferral'],
  ): Cand | null => {
    const c = computeOnce(
      { ...pin(S, pel, al, bd), comparedYears: [y] },
      date,
      only && only.length > 0 ? { ...ctx, variant: { years: y, loanIds: only } } : ctx,
    );
    const row = c.rows.find((r) => r.years === y);
    return row ? { sets: S, pel, al, loanIds: only ?? [], bd, row } : null;
  };
  // Stage 1: each combination of aids at the default durations, every compared duration at once.
  for (const bd of deferralCandidates)
    for (const S of powerset(optional)) {
      const c = computeOnce(
        { ...pin(S, defaultPel, defaultAl, bd), ...(compared ? { comparedYears: compared } : {}) },
        date,
        ctx,
      );
      for (const row of c.rows) add({ sets: S, pel: defaultPel, al: defaultAl, loanIds: [], bd, row });
    }
  const ranked = (y: number) => [...(pool.get(y)?.values() ?? [])].sort((a, b) => compareRows(a.row, b.row));
  // Stage 2: for the best combination of each duration, vary the automatic PEL then Action Logement durations.
  for (const y of [...pool.keys()]) {
    const seen = new Set<string>();
    for (const base of ranked(y)) {
      const key = base.sets.join();
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > 1) break;
      let pel = base.pel;
      let best = base;
      if (pelRange && base.sets.includes('pel_loan'))
        for (const p of durationGrid(pelRange.min, pelRange.max)) {
          const c = one(base.sets, p, base.al, y, undefined, base.bd);
          if (!c) continue;
          add(c);
          if (compareRows(c.row, best.row) < 0) {
            best = c;
            pel = p;
          }
        }
      if (alMax && base.sets.includes('al_pret_accession'))
        for (const a of durationGrid(1, alMax)) {
          const c = one(base.sets, pel, a, y, undefined, base.bd);
          if (c) add(c);
        }
    }
  }
  // Stage 3: for the best plan of each duration, share the amount to borrow between the typed loans differently.
  // (Without a payment limit the typed loans share the amount equally, as the user entered them.)
  if (loanSubsets.length > 0 && all.paymentLimit !== null)
    for (const y of [...pool.keys()])
      for (const base of ranked(y).slice(0, 1))
        for (const only of loanSubsets) {
          const c = one(base.sets, base.pel, base.al, y, only, base.bd);
          if (c) add(c);
        }
  const toOption = (c: Cand): Option => {
    const pinned = pin(c.sets, c.pel, c.al, c.bd);
    const s2 = { ...pinned };
    if (compared) s2.comparedYears = compared;
    else delete s2.comparedYears;
    return { loanIds: c.loanIds, aids: c.row.aids, sim: s2, row: c.row, viable: isViable(c.row) };
  };
  const options: Record<number, Option[]> = {};
  for (const y of pool.keys()) options[y] = ranked(y).slice(0, 3).map(toOption);
  const years = Object.keys(options)
    .map(Number)
    .sort((a, b) => a - b);
  const rows = years.map((y) => options[y]![0]!.row);
  if (rows.length === 0) return { c: all, sim: start };
  const leadRow = [...rows].sort(compareRows)[0]!;
  const lead = options[leadRow.years]![0]!;
  const base = computeOnce(lead.sim, date, {
    ...ctx,
    ...(variantOf(lead, leadRow.years) ? { variant: variantOf(lead, leadRow.years)! } : {}),
  });
  const inPlan = (id: string) => lead.aids.includes(id);
  return {
    c: {
      ...base,
      rows,
      options,
      // Smoothing is a switch of the simulation, whatever aids a given sub-simulation keeps: it must stay reachable.
      smoothable: all.smoothable || base.smoothable,
      pelAuto:
        pelRange && inPlan('pel_loan') && lead.sim.pelYears !== undefined
          ? { years: lead.sim.pelYears }
          : null,
      alAuto:
        alMax && inPlan('al_pret_accession') && lead.sim.alYears !== undefined
          ? { years: lead.sim.alYears }
          : null,
    },
    sim: lead.sim,
  };
}

// The result only depends on the arguments, and the pages ask for the same plan many times per render (cards, summary,
// comparison, results): keep the latest ones. Pure memoisation, nothing is persisted.
const memo = new Map<string, Computation>();
export function computeSimulation(sim: SimulationInput, date: string, ctx: ComputeCtx = {}): Computation {
  const key = JSON.stringify([sim, date, ctx.zone ?? null, ctx.variant ?? null]);
  const hit = memo.get(key);
  if (hit) return hit;
  const c = searchPlan(sim, date, ctx).c;
  memo.set(key, c);
  if (memo.size > 32) memo.delete(memo.keys().next().value as string);
  return c;
}
