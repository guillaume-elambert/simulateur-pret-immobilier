import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import { alerts, cents, debtRatioPercent } from './index';
import { computeSimulation } from './compute';

const sim = (over: Partial<SimulationInput> = {}): SimulationInput => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 't',
  usage: 'primary',
  communeInsee: '33063',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 25_000_000,
  worksCents: 0,
  contributionCents: 3_000_000,
  loans: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'bank',
      amountMode: 'remaining',
      years: 20,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
    },
  ],
  comparedYears: [15, 20],
  ...over,
});

describe('computeSimulation', () => {
  it('chains fees, plan and amortization with the three amounts separate', () => {
    const c = computeSimulation(sim(), '2026-12-11');
    expect(c.fees?.total).toBe(2_033_995);
    expect(c.plan.projectCost).toBe(25_000_000 + 2_033_995);
    expect(c.plan.remainingToFinance).toBe(27_033_995 - 3_000_000);
    expect(c.rows.map((r) => r.years)).toEqual([15, 20]);
    expect(c.rows[1]!.monthlyWithInsurance).toBeGreaterThan(c.rows[1]!.monthlyWithoutInsurance);
    expect(c.rows[0]!.monthlyWithInsurance).toBeGreaterThan(c.rows[1]!.monthlyWithInsurance);
  });
  it('reports incomplete project cost instead of inventing fees', () => {
    const c = computeSimulation(sim({ acquisition: 'build' }), '2026-12-11');
    expect(c.fees).toBeNull();
    expect(c.projectCostComplete).toBe(false);
  });
  it('is not stale: a different rules date changes the result without any stored value (ADR-016)', () => {
    expect(computeSimulation(sim(), '2027-01-02').fees).toBeNull();
  });
  it('new build: partial fees (duties + CSI only) and incomplete project cost', () => {
    const c = computeSimulation(sim({ acquisition: 'new', communeInsee: undefined }), '2026-12-11');
    expect(c.fees?.partial).toBe(true);
    expect(c.projectCostComplete).toBe(false);
    expect(c.plan.projectCost).toBe(25_000_000 + c.fees!.total);
  });
  it('is deterministic', () =>
    expect(computeSimulation(sim(), '2026-12-11')).toEqual(computeSimulation(sim(), '2026-12-11')));
});

// Reference values: Python `decimal` (half-up, per instalment). Plan: 250 000 € Gironde, fees 20 339,95 €, contribution 30 000 €.
describe('computeSimulation — several loans', () => {
  const bank = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'bank',
    amountMode: 'remaining',
    years: 20,
    annualRatePercent: 3.5,
    insuranceRatePercent: 0.3,
  } as const;
  const ptz = {
    id: '33333333-3333-4333-8333-333333333333',
    kind: 'ptz',
    amountMode: 'fixed',
    amountCents: 4_000_000,
    years: 25,
    annualRatePercent: 0,
  } as const;

  it('deducts a fixed loan from the amount to borrow and adds both instalments', () => {
    const c = computeSimulation(sim({ loans: [bank, ptz], comparedYears: [20] }), '2026-12-11');
    expect(c.plan.remainingToFinance).toBe(27_033_995 - 3_000_000 - 4_000_000); // 20 033 995
    const r = c.rows[0]!;
    expect(r.years).toBe(20);
    expect(r.monthlyWithoutInsurance).toBe(116_189 + 13_333);
    expect(r.monthlyWithInsurance).toBe(116_189 + 5_008 + 13_333);
    expect(r.totalInterest).toBe(7_851_393); // the 0 % loan adds none
    expect(r.creditCost).toBe(r.totalInterest + r.totalInsurance);
  });
  it('only the compared duration applies to the remaining-amount loan, fixed loans keep their own term', () => {
    const rows = computeSimulation(sim({ loans: [bank, ptz], comparedYears: [15, 25] }), '2026-12-11').rows;
    expect(rows.map((r) => r.years)).toEqual([15, 25]);
    expect(rows[0]!.monthlyWithoutInsurance).toBeGreaterThan(rows[1]!.monthlyWithoutInsurance);
  });
  it('a second "remaining" loan gets nothing: the amount is never borrowed twice', () => {
    const second = { ...bank, id: '44444444-4444-4444-8444-444444444444' };
    const one = computeSimulation(sim({ loans: [bank], comparedYears: [20] }), '2026-12-11');
    const two = computeSimulation(sim({ loans: [bank, second], comparedYears: [20] }), '2026-12-11');
    expect(two.rows[0]).toEqual(one.rows[0]);
  });
  it('fixed loans larger than the need produce a surplus and no loan on the rest', () => {
    const big = { ...ptz, amountCents: 30_000_000 };
    const c = computeSimulation(sim({ loans: [bank, big], comparedYears: [20] }), '2026-12-11');
    expect(c.plan.remainingToFinance).toBe(0);
    expect(c.plan.surplus).toBe(30_000_000 + 3_000_000 - 27_033_995);
    expect(c.rows[0]!.monthlyWithoutInsurance).toBe(100_000); // only the 25-year 0 % loan: 300 000 € / 300
  });
  it('fixed loans only: one row at the longest loan term, no comparison across durations', () => {
    const c = computeSimulation(
      sim({ loans: [ptz], contributionCents: 23_033_995, comparedYears: [10, 20] }),
      '2026-12-11',
    );
    expect(c.rows).toHaveLength(1);
    expect(c.rows[0]!.years).toBe(25);
    expect(c.rows[0]!.monthlyWithoutInsurance).toBe(13_333);
  });
  it('no loan at all: no rows', () =>
    expect(computeSimulation(sim({ loans: [] }), '2026-12-11').rows).toEqual([]));
});

describe('debt ratio end to end', () => {
  it('uses the monthly payment including insurance and existing debt', () => {
    const bank = {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'bank',
      amountMode: 'remaining',
      years: 20,
      annualRatePercent: 3.5,
      insuranceRatePercent: 0.3,
    } as const;
    const ptz = {
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'ptz',
      amountMode: 'fixed',
      amountCents: 4_000_000,
      years: 25,
      annualRatePercent: 0,
    } as const;
    const row = computeSimulation(sim({ loans: [bank, ptz], comparedYears: [20] }), '2026-12-11').rows[0]!;
    expect(row.monthlyWithInsurance).toBe(134_530);
    const ratio = debtRatioPercent({
      newMonthlyPayments: row.monthlyWithInsurance,
      existingMonthlyDebt: cents(10_000),
      netMonthlyIncome: cents(500_000),
    });
    expect(ratio).toBe(28.91);
    expect(alerts(ratio, 20, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([]);
    const low = debtRatioPercent({
      newMonthlyPayments: row.monthlyWithInsurance,
      existingMonthlyDebt: cents(10_000),
      netMonthlyIncome: cents(380_000),
    });
    expect(low).toBe(38.03);
    expect(alerts(low, 20, { maxDebtRatioPercent: 35, maxYears: 25 })).toEqual([
      { code: 'debt_ratio', value: 38.03, limit: 35 },
    ]);
  });
});
