import { cents, D, toCents, type Cents } from './cents';

export type Deferral = { kind: 'none' } | { kind: 'partial' | 'total'; months: number };
export interface LoanTerms {
  principal: Cents;
  months: number;
  /** Nominal annual rate in percent, e.g. 3.5. Monthly rate = rate / 12 (proportional). */
  annualRatePercent: number;
  /** Borrower insurance, percent per year. */
  insuranceRatePercent?: number;
  /** `initial`: on the initial capital (constant); `remaining`: on the outstanding balance. */
  insuranceBase?: 'initial' | 'remaining';
  deferral?: Deferral;
  /**
   * Front-loaded payments (cents, insurance excluded) for the first months of the amortisation phase: each month pays
   * the larger of this amount and the constant annuity. Once the list is over, the instalment is recomputed on the
   * remaining balance over the remaining months, so it falls below the original annuity and the loan still ends on time.
   */
  boost?: readonly number[];
  /**
   * Voluntary capital repaid on top of the deferral instalments (cents per deferral month, insurance excluded): the
   * surplus of a deferral, used to repay the loan early. Interest still follows the deferral kind.
   */
  deferralBoost?: readonly number[];
}
export interface Instalment {
  month: number;
  interest: Cents;
  principal: Cents;
  insurance: Cents;
  /** interest + principal, insurance excluded */
  payment: Cents;
  balance: Cents;
}
export interface Amortization {
  schedule: Instalment[];
  /** Constant monthly payment during the amortization phase, insurance excluded. */
  monthlyPayment: Cents;
  totalInterest: Cents;
  totalInsurance: Cents;
}

export function amortize(t: LoanTerms): Amortization {
  if (!Number.isInteger(t.months) || t.months < 1) throw new RangeError('months must be a positive integer');
  if (t.principal < 0 || t.annualRatePercent < 0) throw new RangeError('negative input');
  const r = new D(t.annualRatePercent).div(100).div(12);
  const insMonthly = new D(t.insuranceRatePercent ?? 0).div(100).div(12);
  const deferral = t.deferral ?? { kind: 'none' };
  const dMonths = deferral.kind === 'none' ? 0 : deferral.months;
  if (dMonths >= t.months) throw new RangeError('deferral must be shorter than the loan');
  const n = t.months - dMonths;

  // balance at the start of the amortization phase (total deferral capitalises the interest)
  let balance = t.principal as number;
  const rows: Instalment[] = [];
  const insurance = (open: number) =>
    toCents(new D(t.insuranceBase === 'remaining' ? open : t.principal).mul(insMonthly));

  for (let m = 1; m <= dMonths; m++) {
    const interest = toCents(new D(balance).mul(r));
    const extra = Math.min(balance, Math.max(0, t.deferralBoost?.[m - 1] ?? 0));
    const open = balance;
    // Partial: the interest is paid. Total: it is capitalised. Either way the voluntary capital comes off the balance.
    balance = deferral.kind === 'partial' ? balance - extra : balance + interest - extra;
    rows.push({
      month: m,
      interest,
      principal: cents(extra),
      insurance: insurance(open),
      payment: cents((deferral.kind === 'partial' ? interest : 0) + extra),
      balance: cents(balance),
    });
  }

  const start = balance;
  const annuity = (bal: number, months: number) =>
    r.isZero()
      ? toCents(new D(bal).div(months))
      : toCents(new D(bal).mul(r).div(new D(1).minus(new D(1).plus(r).pow(-months))));
  const payment = annuity(start, n);
  const boost = t.boost ?? [];
  let pay = payment;
  for (let k = 1; k <= n; k++) {
    if (boost.length > 0 && k === boost.length + 1) pay = annuity(balance, n - k + 1);
    const interest = toCents(new D(balance).mul(r));
    const last = k === n;
    const due = k <= boost.length ? Math.max(payment, boost[k - 1]!) : pay;
    const principal = cents(last ? balance : Math.max(0, Math.min(balance, due - interest)));
    rows.push({
      month: dMonths + k,
      interest,
      principal,
      // A loan repaid ahead of term (front-loaded payments) no longer carries insurance.
      insurance: balance === 0 ? cents(0) : insurance(balance),
      payment: cents(principal + interest),
      balance: cents(balance - principal),
    });
    balance -= principal;
  }
  return {
    schedule: rows,
    monthlyPayment: payment,
    totalInterest: cents(rows.reduce((a, x) => a + x.interest, 0)),
    totalInsurance: cents(rows.reduce((a, x) => a + x.insurance, 0)),
  };
}
