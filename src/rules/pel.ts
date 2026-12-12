import { cents, D, type Cents } from '../engine/cents';
import { amortize } from '../engine/amortization';
import type { AidResult, Line } from './aid';
import pel from './data/pel_loan.json';
import { getRuleVersion, RuleFileSchema } from './schema';

const RULE = RuleFileSchema.parse(pel);

export interface PelInput {
  usage: 'primary' | 'secondary' | 'rental';
  /** Opening date of the plan (YYYY-MM-DD). */
  openedOn?: string;
  /** Acquired loan rights (interest earned), read from the bank statement. */
  rightsCents?: Cents;
  /** Chosen loan duration in years. */
  years?: number;
  /** Plan has reached its contractual term (4 years) and is within the usable window. */
  planTermReached?: boolean;
  date: string;
}

interface Params {
  maxAmountCents: number;
  minAmount: { cents: number; openedFrom: string; openedTo: string };
  interestMultiplier: number;
  yearsMin: number;
  yearsMax: number;
  ratesByOpening: { from: string; to: string | null; loanRatePercent: number }[];
}

export function evaluatePel(i: PelInput): AidResult {
  const v = getRuleVersion(RULE, i.date);
  const base = {
    id: 'pel_loan',
    amount: null,
    sources: v?.sources.map(({ title, url }) => ({ title, url })) ?? [],
    confidence: (v?.confidence ?? 'unverified') as AidResult['confidence'],
    paidAt: 'closing' as const,
  };
  if (!v)
    return {
      ...base,
      eligible: null,
      steps: [],
      reasons: [{ code: 'pel.rule_not_in_force', params: { date: i.date } }],
    };
  const p = v.parameters as unknown as Params;
  const no: Line[] = [];
  const unknown: Line[] = [];

  if (i.usage !== 'primary') no.push({ code: 'pel.usage' });
  if (i.planTermReached === false) no.push({ code: 'pel.term' });
  if (i.planTermReached === undefined) unknown.push({ code: 'pel.need_term' });
  if (i.rightsCents === undefined || i.rightsCents <= 0) unknown.push({ code: 'pel.need_rights' });
  if (i.years === undefined) unknown.push({ code: 'pel.need_years' });
  else if (i.years < p.yearsMin || i.years > p.yearsMax)
    no.push({ code: 'pel.years', params: { min: p.yearsMin, max: p.yearsMax } });

  let rate: number | null = null;
  if (i.openedOn === undefined) unknown.push({ code: 'pel.need_opening' });
  else {
    const row = p.ratesByOpening.find((r) => i.openedOn! >= r.from && (r.to === null || i.openedOn! <= r.to));
    if (row) rate = row.loanRatePercent;
    else unknown.push({ code: 'pel.opening_not_encoded' });
  }

  const steps: Line[] = [];
  let amount: Cents | null = null;
  let years = 0;
  if (
    rate !== null &&
    i.rightsCents &&
    i.rightsCents > 0 &&
    i.years !== undefined &&
    i.years >= p.yearsMin &&
    i.years <= p.yearsMax
  ) {
    years = i.years;
    const n = years * 12;
    const r = new D(rate).div(100).div(12);
    const factor = r.isZero() ? new D(1).div(n) : r.div(new D(1).sub(new D(1).add(r).pow(-n)));
    const totalInterest = new D(i.rightsCents).mul(p.interestMultiplier);
    // Interest of an annuity loan is linear in the capital: interest = capital x (n x factor - 1).
    const uncapped = totalInterest.div(factor.mul(n).sub(1)).floor();
    let capped = Math.min(uncapped.toNumber(), p.maxAmountCents);
    // The instalments are rounded to the cent one by one: step the capital down until the real interest of the
    // schedule does not exceed 2,5 x the rights (bounded loop, the overshoot is a few cents at most).
    const ceilingInterest = totalInterest.toNumber();
    for (let k = 0; k < 1000 && capped < uncapped.toNumber() + 1; k++) {
      if (
        amortize({ principal: cents(capped), months: n, annualRatePercent: rate }).totalInterest <=
        ceilingInterest
      )
        break;
      capped -= 1;
    }
    amount = cents(capped);
    const monthly = amortize({ principal: amount, months: n, annualRatePercent: rate }).monthlyPayment;
    steps.push({
      code: 'pel.step_interest',
      params: { rights: i.rightsCents / 100, interest: totalInterest.toNumber() / 100 },
    });
    steps.push({
      code: 'pel.step_amount',
      params: { uncapped: uncapped.toNumber() / 100, ceiling: p.maxAmountCents / 100, amount: capped / 100 },
    });
    steps.push({ code: 'pel.step_loan', params: { rate, years, monthly: monthly / 100 } });
    if (
      i.openedOn! >= p.minAmount.openedFrom &&
      i.openedOn! <= p.minAmount.openedTo &&
      capped < p.minAmount.cents
    ) {
      no.push({ code: 'pel.minimum', params: { min: p.minAmount.cents / 100 } });
    }
  }

  if (no.length) return { ...base, eligible: false, amount: cents(0), reasons: no, steps };
  if (unknown.length || amount === null) return { ...base, eligible: null, reasons: unknown, steps };
  return {
    ...base,
    eligible: true,
    amount,
    reasons: [],
    steps,
    loan: { years, deferralYears: 0, annualRatePercent: rate! },
  };
}

/** Allowed loan durations (years) on `date`, or null when no rule is in force. */
export function pelYearsRange(date: string): { min: number; max: number } | null {
  const v = getRuleVersion(RULE, date);
  if (!v) return null;
  const p = v.parameters as unknown as Params;
  return { min: p.yearsMin, max: p.yearsMax };
}
