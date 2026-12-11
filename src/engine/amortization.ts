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
    if (deferral.kind === 'partial') {
      rows.push({
        month: m,
        interest,
        principal: cents(0),
        insurance: insurance(balance),
        payment: interest,
        balance: cents(balance),
      });
    } else {
      balance += interest;
      rows.push({
        month: m,
        interest,
        principal: cents(0),
        insurance: insurance(balance - interest),
        payment: cents(0),
        balance: cents(balance),
      });
    }
  }

  const start = balance;
  const payment = r.isZero()
    ? toCents(new D(start).div(n))
    : toCents(new D(start).mul(r).div(new D(1).minus(new D(1).plus(r).pow(-n))));
  for (let k = 1; k <= n; k++) {
    const interest = toCents(new D(balance).mul(r));
    const last = k === n;
    const principal = cents(last ? balance : Math.min(balance, payment - interest));
    rows.push({
      month: dMonths + k,
      interest,
      principal,
      insurance: insurance(balance),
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
