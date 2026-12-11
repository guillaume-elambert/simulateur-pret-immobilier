import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  alerts,
  amortize,
  buildPlan,
  cents,
  debtRatioPercent,
  minimumIncome,
  remainingIncome,
  taeg,
} from './index';

// Golden cases: reference values computed independently with Python `decimal` (50 digits, half-up to the cent):
// P*r/(1-(1+r)^-n), r = nominal/12. Not taken from a bank simulator: see docs/research/scripts/golden_amortization.py.
describe('amortization — golden cases', () => {
  it('200 000 € at 3.5 % over 20 years', () => {
    const a = amortize({ principal: cents(20_000_000), months: 240, annualRatePercent: 3.5 });
    expect(a.monthlyPayment).toBe(115_992);
    expect(a.totalInterest).toBe(7_838_066);
    expect(a.schedule.at(-1)?.balance).toBe(0);
  });
  it('150 000 € at 4 % over 25 years', () => {
    expect(amortize({ principal: cents(15_000_000), months: 300, annualRatePercent: 4 }).monthlyPayment).toBe(
      79_176,
    );
  });
  it('0 % rate splits the capital evenly', () => {
    const a = amortize({ principal: cents(10_000_000), months: 120, annualRatePercent: 0 });
    expect(a.monthlyPayment).toBe(83_333);
    expect(a.totalInterest).toBe(0);
    expect(a.schedule.at(-1)?.balance).toBe(0);
  });
  it('insurance on initial capital is constant, on remaining capital decreases', () => {
    const base = {
      principal: cents(20_000_000),
      months: 240,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
    };
    const ini = amortize({ ...base, insuranceBase: 'initial' });
    const rem = amortize({ ...base, insuranceBase: 'remaining' });
    expect(ini.schedule[0]?.insurance).toBe(5_000); // 200 000 * 0.30 % / 12 = 50.00 €
    expect(new Set(ini.schedule.map((r) => r.insurance)).size).toBe(1);
    expect(rem.totalInsurance).toBeLessThan(ini.totalInsurance);
  });
  it('partial deferral pays interest only, then amortizes over the remainder', () => {
    const a = amortize({
      principal: cents(10_000_000),
      months: 120,
      annualRatePercent: 3,
      deferral: { kind: 'partial', months: 12 },
    });
    expect(a.schedule.slice(0, 12).every((r) => r.principal === 0 && r.balance === 10_000_000)).toBe(true);
    expect(a.schedule.at(-1)?.balance).toBe(0);
    expect(a.schedule).toHaveLength(120);
  });
  it('total deferral capitalises interest', () => {
    const a = amortize({
      principal: cents(10_000_000),
      months: 120,
      annualRatePercent: 3,
      deferral: { kind: 'total', months: 12 },
    });
    expect(a.schedule[11]?.balance).toBeGreaterThan(10_000_000);
    expect(a.schedule.slice(0, 12).every((r) => r.payment === 0)).toBe(true);
    expect(a.schedule.at(-1)?.balance).toBe(0);
  });
});

describe('amortization — properties', () => {
  const terms = fc.record({
    principal: fc.integer({ min: 100_000, max: 100_000_000 }),
    years: fc.integer({ min: 1, max: 30 }),
    rate: fc.integer({ min: 0, max: 800 }),
  });
  it('amortised capital equals borrowed capital, interest >= 0, balance never negative', () => {
    fc.assert(
      fc.property(terms, ({ principal, years, rate }) => {
        const a = amortize({
          principal: cents(principal),
          months: years * 12,
          annualRatePercent: rate / 100,
        });
        expect(a.schedule.reduce((s, r) => s + r.principal, 0)).toBe(principal);
        expect(a.schedule.every((r) => r.interest >= 0 && r.balance >= 0)).toBe(true);
      }),
    );
  });
  it('monthly payment decreases as the term grows (same rate)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_000_000, max: 100_000_000 }),
        fc.integer({ min: 0, max: 800 }),
        fc.integer({ min: 1, max: 29 }),
        (p, rate, y) => {
          const f = (yy: number) =>
            amortize({ principal: cents(p), months: yy * 12, annualRatePercent: rate / 100 }).monthlyPayment;
          expect(f(y + 1)).toBeLessThanOrEqual(f(y));
        },
      ),
    );
  });
  it('is deterministic', () => {
    const t = {
      principal: cents(12_345_678),
      months: 217,
      annualRatePercent: 2.77,
      insuranceRatePercent: 0.31,
    } as const;
    expect(amortize(t)).toEqual(amortize(t));
  });
});

describe('taeg', () => {
  it('equals the effective rate of the nominal when there are no fees', () => {
    const a = amortize({ principal: cents(20_000_000), months: 240, annualRatePercent: 3.5 });
    expect(
      taeg(
        cents(20_000_000),
        a.schedule.map((r) => r.payment + r.insurance),
      ),
    ).toBeCloseTo(3.5567, 3);
  });
  it('rises with upfront costs and insurance', () => {
    const a = amortize({
      principal: cents(20_000_000),
      months: 240,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
    });
    const flows = a.schedule.map((r) => r.payment + r.insurance);
    expect(taeg(cents(19_700_000), flows)!).toBeGreaterThan(taeg(cents(20_000_000), flows)!);
  });
  it('returns null when nothing is received', () => expect(taeg(cents(0), [100])).toBeNull());
});

describe('financing plan — three amounts never mixed', () => {
  it('builds project cost, financing need and remaining amount', () => {
    const p = buildPlan({
      price: cents(20_000_000),
      works: cents(2_000_000),
      additionalCosts: cents(1_600_000),
      financingCosts: cents(300_000),
      contribution: cents(3_000_000),
      fixedResources: [cents(5_000_000)],
    });
    expect(p.projectCost).toBe(23_900_000); // price + works + fees + financing costs
    expect(p.financingNeed).toBe(20_900_000); // minus the contribution
    expect(p.remainingToFinance).toBe(15_900_000);
    expect(p.surplus).toBe(0);
  });
  it('reports a surplus instead of a negative loan', () => {
    const p = buildPlan({
      price: cents(100),
      works: cents(0),
      additionalCosts: cents(0),
      financingCosts: cents(0),
      contribution: cents(500),
      fixedResources: [],
    });
    expect(p.remainingToFinance).toBe(0);
    expect(p.surplus).toBe(400);
  });
});

describe('ratios and alerts', () => {
  const i = {
    newMonthlyPayments: cents(120_000),
    existingMonthlyDebt: cents(10_000),
    netMonthlyIncome: cents(400_000),
  };
  it('computes the debt ratio and remaining income', () => {
    expect(debtRatioPercent(i)).toBe(32.5);
    expect(remainingIncome({ ...i, otherMonthlyCharges: cents(50_000) })).toBe(220_000);
    expect(debtRatioPercent({ ...i, netMonthlyIncome: cents(0) })).toBeNull();
  });
  it('minimum income for a target ratio', () => expect(minimumIncome(i, 35)).toBe(371_429));
  it('alerts use limits passed in (from rules), never constants', () => {
    expect(alerts(36, 25, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([
      { code: 'debt_ratio', value: 36, limit: 35 },
    ]);
    expect(alerts(30, 27, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([
      { code: 'duration', value: 27, limit: 25 },
    ]);
    expect(alerts(null, 20, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([]);
  });
});
