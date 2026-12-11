import { describe, expect, it } from 'vitest';
import { cents } from '../engine/cents';
import { evaluateMprAmpleur, type MprInput } from './maprimerenov';

const e = (n: number) => cents(n * 100);
const base: MprInput = {
  usage: 'primary',
  acquisition: 'existing',
  propertyType: 'apartment',
  department: '33',
  occupants: 1,
  referenceIncomeN1Cents: e(17_363),
  dwellingOver15Years: true,
  dpeBeforeWorks: 'F',
  dpeAfterWorks: 'D',
  insulationPosts: 2,
  rgeContractors: true,
  fossilHeatingAfterWorks: false,
  worksHtCents: e(40_000),
  date: '2026-12-11',
};
const run = (o: Partial<MprInput> = {}) => evaluateMprAmpleur({ ...base, ...o });

// Golden cases: hand calculations from the published scale and rates (Service-Public F35083 / France Rénov', read 2026-12-11).
describe("MaPrimeRénov' ampleur — amount = rate x min(works excl. VAT, ceiling)", () => {
  it('blue (1 person, RFR 17 363 €), 2-class gain, works 40 000 € HT: ceiling 30 000 € -> 80 % = 24 000 €', () => {
    const r = run();
    expect(r.eligible).toBe(true);
    expect(r.amount).toBe(2_400_000);
    expect(r.paidAt).toBe('after_works');
  });
  it('3-class gain raises the ceiling to 40 000 € HT: G -> D, works 50 000 € HT -> 32 000 €', () => {
    expect(run({ dpeBeforeWorks: 'G', dpeAfterWorks: 'D', worksHtCents: e(50_000) }).amount).toBe(3_200_000);
  });
  it('works under the ceiling are used as is: yellow, 20 000 € HT -> 60 % = 12 000 €', () => {
    expect(run({ referenceIncomeN1Cents: e(22_259), worksHtCents: e(20_000) }).amount).toBe(1_200_000);
  });
  it('purple 45 % and pink 10 % on a 30 000 € base', () => {
    expect(run({ referenceIncomeN1Cents: e(31_185), worksHtCents: e(30_000) }).amount).toBe(1_350_000);
    expect(run({ referenceIncomeN1Cents: e(31_186), worksHtCents: e(30_000) }).amount).toBe(300_000);
  });
});

describe("MaPrimeRénov' ampleur — income colours (inclusive thresholds)", () => {
  const colour = (rfr: number, o: Partial<MprInput> = {}) =>
    run({ referenceIncomeN1Cents: e(rfr), ...o }).steps.find((s) => s.code === 'mpr.step_colour')!.params!
      .colour;
  it('outside Île-de-France, 1 person: 17 363 blue / 17 364 yellow / 22 259 yellow / 22 260 purple', () => {
    expect([colour(17_363), colour(17_364), colour(22_259), colour(22_260)]).toEqual([
      'blue',
      'yellow',
      'yellow',
      'purple',
    ]);
  });
  it('Île-de-France has higher ceilings: 24 031 € is blue in Paris, purple in Gironde (22 259 < 24 031 <= 31 185)', () => {
    expect(colour(24_031, { department: '75' })).toBe('blue');
    expect(colour(24_031, { department: '33' })).toBe('purple');
  });
  it('adds the per-person increment beyond 5 people (outside IdF, blue, 6 people: 40 835 + 5 151 = 45 986 €)', () => {
    expect(colour(45_986, { occupants: 6 })).toBe('blue');
    expect(colour(45_987, { occupants: 6 })).toBe('yellow');
  });
  it('2 people outside IdF: blue 25 393 €, yellow 32 553 €, purple 45 842 €', () => {
    expect([
      colour(25_393, { occupants: 2 }),
      colour(32_553, { occupants: 2 }),
      colour(45_842, { occupants: 2 }),
      colour(45_843, { occupants: 2 }),
    ]).toEqual(['blue', 'yellow', 'purple', 'pink']);
  });
});

describe("MaPrimeRénov' ampleur — conditions", () => {
  const codes = (o: Partial<MprInput>) => run(o).reasons.map((r) => r.code);
  it('refuses a secondary home and a purchase of new housing', () => {
    expect(codes({ usage: 'secondary' })).toContain('mpr.usage');
    expect(codes({ acquisition: 'new' })).toContain('mpr.not_existing');
  });
  it('requires a dwelling over 15 years, DPE E/F/G before works, a 2-class gain, 2 insulation posts and RGE', () => {
    expect(codes({ dwellingOver15Years: false })).toContain('mpr.too_recent');
    expect(codes({ dpeBeforeWorks: 'D' })).toContain('mpr.dpe_before');
    expect(codes({ dpeBeforeWorks: 'F', dpeAfterWorks: 'E' })).toContain('mpr.gain');
    expect(codes({ insulationPosts: 1 })).toContain('mpr.posts');
    expect(codes({ rgeContractors: false })).toContain('mpr.rge');
  });
  it('refuses a house keeping a fossil heating system since 2026-09-01, but not an apartment', () => {
    expect(codes({ propertyType: 'house', fossilHeatingAfterWorks: true })).toContain('mpr.fossil');
    expect(run({ propertyType: 'apartment', fossilHeatingAfterWorks: undefined }).eligible).toBe(true);
  });
  it('never decides or invents an amount when inputs are missing', () => {
    for (const o of [
      { dwellingOver15Years: undefined },
      { rgeContractors: undefined },
      { dpeBeforeWorks: undefined },
      { dpeAfterWorks: undefined },
      { insulationPosts: undefined },
      { worksHtCents: undefined },
      { occupants: undefined },
      { referenceIncomeN1Cents: undefined },
      { department: undefined },
      { propertyType: 'house' as const, fossilHeatingAfterWorks: undefined },
    ]) {
      const r = run(o);
      expect(r.eligible).toBeNull();
      expect(r.amount).toBeNull();
    }
  });
  it('is "à confirmer" before the guichet reopened (2026-02-23), always warns about 2027 and the payment after works', () => {
    expect(run({ date: '2026-02-22' }).eligible).toBeNull();
    expect(run({ date: '2026-02-23' }).eligible).toBe(true);
    expect(run().steps.map((s) => s.code)).toEqual(
      expect.arrayContaining(['mpr.step_after_works', 'mpr.step_2027']),
    );
    expect(run().sources.length).toBeGreaterThan(0);
  });
});

describe("MaPrimeRénov' ampleur — overseas", () => {
  it('stays undecided overseas (metropolitan scale only) and never gives an amount', () => {
    for (const department of ['971', '974', '976', '988']) {
      const r = run({ department });
      expect(r.eligible).toBeNull();
      expect(r.amount).toBeNull();
      expect(r.reasons.map((x) => x.code)).toContain('mpr.overseas');
    }
    expect(run({ department: '2A' }).eligible).toBe(true);
  });
});
