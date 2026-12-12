import type { TFunction } from 'i18next';
import { activeBankDeferral, type SimulationInput } from '../../domain/simulation';
import type { Computation, DurationRow, Option } from '../../engine/compute';
import type { Alert } from '../../engine/ratios';

export type DecisionTone = 'kept' | 'left' | 'warn' | 'info';
/** Where the user can change what a decision rests on (a section of the results page). */
export type DecisionTarget = 'durations' | 'aids' | 'deferrals' | 'detail';

export interface Decision {
  id: string;
  tone: DecisionTone;
  text: string;
  detail?: string;
  target?: DecisionTarget;
}

export interface DecisionsInput {
  t: TFunction;
  eur: (cents: number) => string;
  num: (v: number) => string;
  sim: SimulationInput;
  /** The computation of the sub-simulation shown (its aids, its loans). */
  c: Computation;
  /** Best row of every compared duration. */
  rows: DurationRow[];
  shown: DurationRow;
  /** The duration is the best one (not picked by the user). */
  isBest: boolean;
  /** Alternatives of the shown duration, best first. */
  alts: Option[];
  alertText: (a: Alert) => string;
  deferralText: (w: NonNullable<DurationRow['deferralWindow']>) => string;
  pelAutoYears: number | null;
  alAutoYears: number | null;
}

const isLoanAid = (a: Computation['aids'][number]) =>
  a.loan !== undefined || a.repaidAfterWorks !== undefined;

/**
 * What the simulator decided for the plan on screen, and why, in the order a reader asks: which term, which aids,
 * how the amount is shared, which deferral, which tolerance. Pure: it only reads figures the engine already produced.
 */
export function buildDecisions(i: DecisionsInput): Decision[] {
  const { t, eur, num, sim, c, rows, shown, alts } = i;
  const out: Decision[] = [];

  // 1. The term.
  const fits = shown.alerts.length === 0 && shown.shortfall === 0;
  const others = rows.filter((r) => r !== shown && (r.alerts.length > 0 || r.shortfall > 0));
  const why = [
    ...new Set(
      others
        .flatMap((r) => r.alerts.map((a) => i.alertText(a)))
        .concat(
          others.some((r) => r.shortfall > 0 && r.alerts.length === 0) ? [t('decision.overLimit')] : [],
        ),
    ),
  ].join(', ');
  out.push({
    id: 'term',
    tone: fits ? 'kept' : 'warn',
    text: !fits
      ? t('decision.termClosest', { years: shown.years })
      : i.isBest
        ? t('decision.termBest', { years: shown.years })
        : t('decision.termPicked', { years: shown.years }),
    detail:
      others.length > 0
        ? t('decision.termOthers', { years: others.map((r) => r.years).join(', '), why })
        : undefined,
    target: 'durations',
  });

  // 2. The aids: kept, left out (with what keeping them would cost), to check, not eligible.
  const notEligible: string[] = [];
  for (const a of c.aids) {
    const name = t(`aid.name.${a.id}`);
    if (a.eligible === false) {
      notEligible.push(name);
      continue;
    }
    if (a.eligible === null) {
      const r = a.reasons[0];
      out.push({
        id: `aid-${a.id}`,
        tone: 'warn',
        text: t('decision.aidCheck', { aid: name }),
        detail: r ? t(`aid.${r.code}`) : undefined,
        target: 'aids',
      });
      continue;
    }
    if (!a.amount) continue;
    if (!isLoanAid(a)) {
      out.push({
        id: `aid-${a.id}`,
        tone: 'kept',
        text: t('decision.aidGrant', { aid: name, amount: eur(a.amount) }),
        target: 'aids',
      });
      continue;
    }
    if (shown.aids.includes(a.id)) {
      out.push({
        id: `aid-${a.id}`,
        tone: 'kept',
        text: t('decision.aidKept', { aid: name, amount: eur(a.amount) }),
        target: 'aids',
      });
      continue;
    }
    // Left out: say what keeping it would cost, when an alternative of the same duration keeps it.
    const withIt = alts.find((o) => o.aids.includes(a.id));
    const extra = withIt ? withIt.row.creditCost - shown.creditCost : 0;
    out.push({
      id: `aid-${a.id}`,
      tone: 'left',
      text: t('decision.aidLeft', { aid: name, amount: eur(a.amount) }),
      detail: extra > 0 ? t('decision.aidLeftCost', { amount: eur(extra) }) : t('decision.aidLeftWhy'),
      target: 'aids',
    });
  }
  if (notEligible.length > 0)
    out.push({
      id: 'aids-no',
      tone: 'info',
      text: t('decision.aidsNotEligible', { aids: notEligible.join(', ') }),
      target: 'aids',
    });

  // 3. Durations the simulator found for the PEL and the Action Logement loans.
  for (const [id, years] of [
    ['pel_loan', i.pelAutoYears],
    ['al_pret_accession', i.alAutoYears],
  ] as const)
    if (years !== null)
      out.push({
        id: `auto-${id}`,
        tone: 'kept',
        text: t('decision.autoYears', { aid: t(`aid.name.${id}`), years }),
        target: 'aids',
      });

  // 4. How the amount to borrow is shared between the typed loans.
  const bankLoans = shown.loans.filter(
    (l) => c.comparedLoanId !== null && sim.loans.some((x) => x.id === l.id),
  );
  const sharing = sim.loans.filter((l) => l.amountMode === 'remaining').length >= 2;
  if (sharing && bankLoans.length > 0) {
    const total = bankLoans.reduce((a, l) => a + l.principal, 0);
    out.push({
      id: 'split',
      tone: 'kept',
      text: t('decision.split'),
      detail: bankLoans
        .map(
          (l) =>
            `${eur(l.principal)} (${num(total > 0 ? (l.principal / total) * 100 : 0)} %) · ${t('chart.years', { n: l.years })}`,
        )
        .join(' + '),
      target: 'detail',
    });
  }
  const compared = shown.loans.find((l) => l.id === c.comparedLoanId);
  const typed = sim.loans.find((x) => x.id === c.comparedLoanId)?.years;
  if (compared && typed !== undefined && typed !== compared.years)
    out.push({
      id: 'compared',
      tone: 'info',
      text: t('decision.comparedLoan', { years: compared.years, typed }),
      target: 'durations',
    });

  // 5. The deferral.
  const w = shown.deferralWindow;
  const deferred = shown.loans.filter((l) => l.deferral !== null);
  const bd = activeBankDeferral(sim);
  if (w && deferred.length > 0) {
    const auto = bd?.kind === undefined && !deferred.some((l) => l.deferral?.source === 'item');
    out.push({
      id: 'deferral',
      tone: w.assumedDeferralAids.length > 0 ? 'warn' : 'kept',
      text: t(auto ? 'decision.deferralAuto' : 'decision.deferralManual', { text: i.deferralText(w) }),
      detail: t('decision.deferralDetail', {
        monthly: eur(w.monthly),
        charges: eur(w.charges),
        ratio: w.ratioPercent === null ? '—' : num(w.ratioPercent),
      }),
      target: 'deferrals',
    });
    if (w.assumedDeferralAids.length > 0)
      out.push({
        id: 'deferral-assumed',
        tone: 'warn',
        text: t('decision.deferralAssumed'),
        target: 'deferrals',
      });
  } else if (w) {
    out.push({
      id: 'deferral',
      tone: 'info',
      text: t(bd?.kind === undefined ? 'decision.deferralNoneAuto' : 'decision.deferralNone'),
      target: 'deferrals',
    });
  }

  // 6. Smoothing and tolerance (they only act on plans with a deferral).
  if (c.smoothing && c.paymentLimit)
    out.push({
      id: 'smoothing',
      tone: 'kept',
      text: t('decision.smoothing', { limit: eur(c.paymentLimit.cents), months: c.smoothing.months }),
      target: 'deferrals',
    });
  if (deferred.length > 0 || w?.kind)
    out.push({
      id: 'tolerance',
      tone: 'info',
      text: t('decision.tolerance', { percent: num(sim.tolerancePercent ?? 1.5) }),
      target: 'deferrals',
    });
  return out;
}
