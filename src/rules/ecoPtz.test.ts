import { describe, expect, it } from 'vitest';
import { cents } from '../engine/cents';
import { evaluateEcoPtz, type EcoPtzInput } from './ecoPtz';

const e = (n: number) => cents(n * 100);
const base: EcoPtzInput = {
  usage: 'primary',
  acquisition: 'existing',
  category: 'two',
  worksCents: e(22_000),
  dwellingOver2Years: true,
  rgeContractors: true,
  date: '2026-12-11',
};
const run = (o: Partial<EcoPtzInput> = {}) => evaluateEcoPtz({ ...base, ...o });

// Golden cases: hand calculations from the published ceilings (Service-Public F19905 / BOFiP / ANIL, read 2026-12-11).
describe('eco-PTZ — amount = min(works, ceiling of the works category)', () => {
  const cases: [EcoPtzInput['category'], number, number, number][] = [
    ['windows', 10_000, 7_000, 15],
    ['single', 9_000, 9_000, 15],
    ['single', 20_000, 15_000, 15],
    ['two', 22_000, 22_000, 15],
    ['two', 40_000, 25_000, 15],
    ['three_plus', 35_000, 30_000, 15],
    ['global', 60_000, 50_000, 20],
    ['anc', 12_000, 10_000, 15],
  ];
  it.each(cases)('%s: works %d € -> %d € over %d years at 0 %%', (category, works, amount, years) => {
    const r = run({ category, worksCents: e(works), globalConditionsMet: true });
    expect(r.eligible).toBe(true);
    expect(r.amount).toBe(e(amount));
    expect(r.loan).toEqual({ years, deferralYears: 0, annualRatePercent: 0 });
  });
});

describe('eco-PTZ — conditions', () => {
  it('has no income condition: eligible without any household data', () => expect(run().eligible).toBe(true));
  it('refuses a secondary home, a new build and a dwelling under 2 years', () => {
    expect(run({ usage: 'secondary' }).eligible).toBe(false);
    expect(run({ acquisition: 'new' }).reasons.map((x) => x.code)).toContain('eco.not_existing');
    expect(run({ dwellingOver2Years: false }).reasons.map((x) => x.code)).toContain('eco.too_recent');
  });
  it('requires RGE contractors except for non-collective sanitation', () => {
    expect(run({ rgeContractors: false }).reasons.map((x) => x.code)).toContain('eco.rge');
    expect(run({ category: 'anc', worksCents: e(8_000), rgeContractors: false }).eligible).toBe(true);
  });
  it('requires the global-renovation conditions', () => {
    expect(run({ category: 'global', globalConditionsMet: false }).reasons.map((x) => x.code)).toContain(
      'eco.global_conditions',
    );
    expect(run({ category: 'global', globalConditionsMet: undefined }).eligible).toBeNull();
  });
  it('never invents an amount when inputs are missing', () => {
    for (const o of [
      { category: undefined },
      { worksCents: undefined },
      { dwellingOver2Years: undefined },
      { rgeContractors: undefined },
    ]) {
      const r = run(o);
      expect(r.eligible).toBeNull();
      expect(r.amount).toBeNull();
    }
  });
  it('is "à confirmer" after the end of offers (2027-12-31) and before the first verification', () => {
    expect(run({ date: '2027-12-31' }).eligible).toBe(true);
    expect(run({ date: '2028-01-01' }).eligible).toBeNull();
    expect(run({ date: '2026-12-10' }).eligible).toBeNull();
  });
  it('carries its sources and a PTZ-cost step', () => {
    const r = run();
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.steps.map((s) => s.code)).toContain('eco.step_ptz_cost');
  });
});
