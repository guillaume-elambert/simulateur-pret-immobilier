import { describe, expect, it } from 'vitest';
import { applyDefaults, matchesDefaults, SharedDefaultsSchema } from './defaults';
import type { SimulationInput } from './simulation';

const sim = (over: Partial<SimulationInput> = {}): SimulationInput => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'x',
  usage: 'primary',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 20_000_000,
  worksCents: 0,
  contributionCents: 1_000_000,
  loans: [],
  ...over,
});
const loan = (id: string, years: number, rate: number) =>
  ({ id, kind: 'bank', amountMode: 'remaining', years, annualRatePercent: rate }) as const;

describe('common values', () => {
  const defaults = SharedDefaultsSchema.parse({
    netMonthlyIncomeCents: 450_000,
    brokerFeeCents: 200_000,
    loans: [
      loan('22222222-2222-4222-8222-222222222222', 15, 3),
      loan('33333333-3333-4333-8333-333333333333', 25, 4),
    ],
    targetMonthly: { kind: 'ratio', percent: 30 },
  });
  let n = 0;
  const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

  it('copies the values that are set, regenerates loan ids and leaves the rest alone', () => {
    const out = applyDefaults(sim({ priceCents: 1, occupants: 3 }), defaults, newId);
    expect(out.netMonthlyIncomeCents).toBe(450_000);
    expect(out.brokerFeeCents).toBe(200_000);
    expect(out.targetMonthly).toEqual({ kind: 'ratio', percent: 30 });
    expect(out.loans.map((l) => [l.years, l.annualRatePercent])).toEqual([
      [15, 3],
      [25, 4],
    ]);
    expect(out.loans.map((l) => l.id)).not.toContain('22222222-2222-4222-8222-222222222222');
    expect(out.priceCents).toBe(1); // project data is never a common value
    expect(out.occupants).toBe(3); // not set in the common values: kept
  });
  it('detects whether a simulation is aligned, ignoring loan ids', () => {
    const aligned = applyDefaults(sim(), defaults, newId);
    expect(matchesDefaults(aligned, defaults)).toBe(true);
    expect(matchesDefaults({ ...aligned, brokerFeeCents: 1 }, defaults)).toBe(false);
    expect(matchesDefaults({ ...aligned, loans: aligned.loans.slice(0, 1) }, defaults)).toBe(false);
  });
  it('rejects project data and derived fields', () => {
    expect(() => SharedDefaultsSchema.parse({ priceCents: 1 })).toThrow();
    expect(() => SharedDefaultsSchema.parse({ monthly: 1 })).toThrow();
  });
  it('carries the tolerance, which a simulation can still override', () => {
    const d = SharedDefaultsSchema.parse({ tolerancePercent: 2 });
    const a = applyDefaults(sim(), d, () => 'x');
    expect(a.tolerancePercent).toBe(2);
    expect(matchesDefaults(a, d)).toBe(true);
    expect(matchesDefaults({ ...a, tolerancePercent: 1 }, d)).toBe(false);
    expect(SharedDefaultsSchema.safeParse({ tolerancePercent: 5 }).success).toBe(false);
  });
});
