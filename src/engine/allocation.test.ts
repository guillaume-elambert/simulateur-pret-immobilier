import { describe, expect, it } from 'vitest';
import { amortize } from './amortization';
import { lifetimeCostFactor, monthlyFactor, splitRemaining } from './allocation';
import { cents } from './cents';

const short = { id: 'short', ...{ months: 120, annualRatePercent: 3, insuranceRatePercent: 0.3 } };
const long = { id: 'long', ...{ months: 300, annualRatePercent: 4, insuranceRatePercent: 0.3 } };
const loans = [short, long].map((l) => ({ id: l.id, factor: monthlyFactor(l), cost: lifetimeCostFactor(l) }));
const monthly = (amounts: Map<string, number>) =>
  [short, long].reduce((s, l) => {
    const p = amounts.get(l.id)!;
    if (p === 0) return s;
    const a = amortize({
      principal: p as never,
      months: l.months,
      annualRatePercent: l.annualRatePercent,
      insuranceRatePercent: l.insuranceRatePercent,
    });
    return s + a.monthlyPayment + a.schedule[0]!.insurance;
  }, 0);

describe('monthlyFactor', () => {
  it('is the monthly cost per cent borrowed (annuity + insurance on the initial capital)', () => {
    // 100 000 €, 3 %, 120 months: 965,61 € + 25,00 € insurance (reference computed in Python Decimal)
    expect(monthlyFactor(short) * 10_000_000).toBeCloseTo(96_561 + 2_500, -1);
  });
  it('ranks a short, cheap-rate loan above a long, dearer-rate one', () => {
    expect(loans[0]!.factor).toBeGreaterThan(loans[1]!.factor);
  });
});

describe('splitRemaining', () => {
  const total = cents(27_000_000); // 270 000 €
  it('reaches a target inside the achievable range to within a few euros, amounts adding up to the total', () => {
    const target = 160_000; // 1 600 € / month
    const { amounts, outcome } = splitRemaining(total, loans, target);
    expect(outcome).toBe('exact');
    expect([...amounts.values()].reduce((a, b) => a + b, 0)).toBe(total);
    expect(Math.abs(monthly(amounts) - target)).toBeLessThan(300); // < 3 €: rounding of two schedules
    expect(amounts.get('short')!).toBeGreaterThan(0);
    expect(amounts.get('long')!).toBeGreaterThan(0);
  });
  it('puts everything in the loan that is cheapest per month when the target is too low, and in the dearest when too high', () => {
    expect(splitRemaining(total, loans, 1).outcome).toBe('below_range');
    expect(splitRemaining(total, loans, 1).amounts.get('long')).toBe(total);
    expect(splitRemaining(total, loans, 10_000_000).outcome).toBe('above_range');
    expect(splitRemaining(total, loans, 10_000_000).amounts.get('short')).toBe(total);
  });
  it('shares equally without a target and for a single loan', () => {
    const eq = splitRemaining(cents(10_001), loans, null);
    expect(eq.outcome).toBe('equal');
    expect([...eq.amounts.values()]).toEqual([5_001, 5_000]);
    expect(splitRemaining(cents(500), [loans[0]!], 123).amounts.get('short')).toBe(500);
  });
  it('is monotone: a higher target never gives less to the short loan', () => {
    let last = -1;
    for (let t = 135_000; t <= 190_000; t += 5_000) {
      const v = splitRemaining(total, loans, t).amounts.get('short')!;
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
  it('with three loans, two neighbours share the amount and the total is kept', () => {
    const three = [...loans, { id: 'mid', factor: (loans[0]!.factor + loans[1]!.factor) / 2, cost: 0.2 }];
    const r = splitRemaining(
      total,
      three,
      (total * ((loans[0]!.factor + loans[1]!.factor) / 2 + loans[1]!.factor)) / 2,
    );
    expect([...r.amounts.values()].reduce((a, b) => a + b, 0)).toBe(total);
    expect([...r.amounts.values()].filter((v) => v > 0).length).toBeLessThanOrEqual(2);
  });

  it('a target above what the need requires puts everything on the loan that costs the least over its life', () => {
    // 0 % over 20 years vs 4 % over 25 years: the 0 % loan has the lower monthly payment AND the lower cost.
    const zero = { months: 240, annualRatePercent: 0, insuranceRatePercent: 0 };
    const four = { months: 300, annualRatePercent: 4, insuranceRatePercent: 0.3 };
    const two = [
      { id: 'zero', factor: monthlyFactor(zero), cost: lifetimeCostFactor(zero) },
      { id: 'four', factor: monthlyFactor(four), cost: lifetimeCostFactor(four) },
    ];
    const r = splitRemaining(cents(6_593_800), two, 140_000);
    expect(r.outcome).toBe('above_range');
    expect(r.amounts.get('zero')).toBe(6_593_800);
    expect(r.amounts.get('four')).toBe(0);
  });

  it('with the ceiling not binding for the cheapest loan, it keeps that loan alone instead of mixing up to the ceiling', () => {
    // 3.51 % and 4.05 % over 15 years: the 4.05 % loan is the heavier one, but the 3.51 % loan fits under the target alone.
    const cheap = { months: 180, annualRatePercent: 3.51, insuranceRatePercent: 0.3 };
    const dear = { months: 180, annualRatePercent: 4.05, insuranceRatePercent: 0.3 };
    const two = [
      { id: 'cheap', factor: monthlyFactor(cheap), cost: lifetimeCostFactor(cheap) },
      { id: 'dear', factor: monthlyFactor(dear), cost: lifetimeCostFactor(dear) },
    ];
    const total = cents(6_593_800);
    const target = Math.round(total * two[1]!.factor) - 100; // just under the dear loan alone
    const r = splitRemaining(total, two, target);
    expect(r.amounts.get('cheap')).toBe(total);
    expect(r.amounts.get('dear')).toBe(0);
  });
  it('mixes up to the ceiling when the heavier loan is also the cheaper over its life', () => {
    const r = splitRemaining(cents(27_000_000), loans, 160_000);
    expect(r.outcome).toBe('exact');
    expect(r.amounts.get('short')!).toBeGreaterThan(0);
    expect(r.amounts.get('long')!).toBeGreaterThan(0);
  });
});
