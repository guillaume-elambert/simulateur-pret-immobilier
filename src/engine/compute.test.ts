import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../domain/simulation';
import { computeSimulation } from './compute';

const sim = (over: Partial<SimulationInput> = {}): SimulationInput => ({
  id: '11111111-1111-4111-8111-111111111111', name: 't', usage: 'primary', communeInsee: '33063', propertyType: 'apartment',
  acquisition: 'existing', priceCents: 25_000_000, worksCents: 0, contributionCents: 3_000_000,
  loans: [{ id: '22222222-2222-4222-8222-222222222222', kind: 'bank', amountMode: 'remaining', years: 20, annualRatePercent: 3.5, insuranceRatePercent: 0.3 }],
  comparedYears: [15, 20], ...over,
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
    const c = computeSimulation(sim({ acquisition: 'new' }), '2026-12-11');
    expect(c.fees).toBeNull();
    expect(c.projectCostComplete).toBe(false);
  });
  it('is not stale: a different rules date changes the result without any stored value (ADR-016)', () => {
    expect(computeSimulation(sim(), '2027-01-02').fees).toBeNull();
  });
  it('is deterministic', () => expect(computeSimulation(sim(), '2026-12-11')).toEqual(computeSimulation(sim(), '2026-12-11')));
});
