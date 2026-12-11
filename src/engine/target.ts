import type { TargetMonthly } from '../domain/simulation';

export interface ResolvedTarget {
  /** Monthly payment to reach for the new loans (cents), after the cap; null when it cannot be worked out. */
  cents: number | null;
  /** The request was above the maximum debt ratio and has been lowered to it. */
  capped: boolean;
  /** Highest monthly payment of the new loans that keeps the debt ratio at its maximum (needs the income). */
  capCents: number | null;
  /** The other measure, for display only: total debt ratio when typed in euros, euros when typed as a ratio. */
  equivalentRatioPercent: number | null;
  equivalentCents: number | null;
}

/**
 * A ratio target is the TOTAL debt ratio (new loans + existing debt) over the net income, so the monthly payment
 * of the new loans is `ratio x income - existing debt`. An amount target is that payment itself. Either way it can
 * never exceed the maximum debt ratio (`maxRatioPercent`, from the HCSF rule data, never typed here).
 */
export function resolveTarget(
  target: TargetMonthly | undefined,
  incomeCents: number,
  existingDebtCents: number,
  maxRatioPercent: number | null,
): ResolvedTarget {
  const capCents =
    incomeCents > 0 && maxRatioPercent !== null
      ? Math.max(0, Math.floor((incomeCents * maxRatioPercent) / 100) - existingDebtCents)
      : null;
  const none: ResolvedTarget = {
    cents: null,
    capped: false,
    capCents,
    equivalentRatioPercent: null,
    equivalentCents: null,
  };
  if (!target) return none;
  const asked =
    target.kind === 'euros'
      ? target.cents
      : incomeCents > 0
        ? Math.round((target.percent * incomeCents) / 100) - existingDebtCents
        : null;
  if (asked === null || asked <= 0) return none;
  const capped = capCents !== null && asked > capCents;
  const cents = capped ? capCents : asked;
  if (cents === null || cents <= 0) return { ...none, capped };
  return {
    cents,
    capped,
    capCents,
    equivalentRatioPercent: incomeCents > 0 ? ((cents + existingDebtCents) / incomeCents) * 100 : null,
    equivalentCents: cents,
  };
}
