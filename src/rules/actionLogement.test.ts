import { describe, expect, it } from 'vitest';
import { amortize } from '../engine/amortization';
import { cents } from '../engine/cents';
import { evaluateActionLogementAccession, type ActionLogementInput } from './actionLogement';

const e = (n: number) => cents(n * 100);
const base: ActionLogementInput = {
  usage: 'primary',
  acquisition: 'new',
  zone: 'B1',
  occupants: 2,
  referenceIncomeCents: e(40_000),
  firstTimeBuyer: true,
  noPropertyLast10Years: true,
  privateEmployer10Plus: true,
  totalCostCents: e(250_000),
  otherSupportCents: e(0),
  date: '2026-12-11',
};
const run = (o: Partial<ActionLogementInput> = {}) => evaluateActionLogementAccession({ ...base, ...o });

// Golden cases: hand calculations from the Action Logement page and ceilings table (read 2026-12-11).
describe('Action Logement accession loan — amount = min(30 000 €, 40 % of cost, cost - other support)', () => {
  it('large project: capped at 30 000 €, 1 % over 25 years', () => {
    const r = run();
    expect(r.eligible).toBe(true);
    expect(r.amount).toBe(3_000_000); // 40 % of 250 000 € = 100 000 €
    // A deferral is presumed possible (section 7 of the Action Logement credit information page), not fixed by the rules.
    expect(r.loan).toEqual({ years: 25, deferralYears: 0, annualRatePercent: 1, optionalDeferral: true });
    expect(r.steps.map((x) => x.code)).toContain('al.step_deferral');
  });
  it('small project: 40 % of the cost applies (60 000 € -> 24 000 €)', () =>
    expect(run({ totalCostCents: e(60_000) }).amount).toBe(2_400_000));
  it('cost minus other support applies when lower (60 000 € cost, 45 000 € other -> 15 000 €)', () =>
    expect(run({ totalCostCents: e(60_000), otherSupportCents: e(45_000) }).amount).toBe(1_500_000));
  it('official example: 30 000 € at 1 % over 25 years = 113,06 € without insurance (117,23 € with the 4,17 € insurance of the page)', () => {
    expect(amortize({ principal: e(30_000), months: 300, annualRatePercent: 1 }).monthlyPayment).toBe(11_306);
    expect(11_306 + 417).toBe(11_723);
  });
});

describe('Action Logement — resource ceilings (inclusive), by zone and household size', () => {
  it('B1, 2 people: 48 268 € accepted, 48 269 € refused', () => {
    expect(run({ referenceIncomeCents: e(48_268) }).eligible).toBe(true);
    expect(run({ referenceIncomeCents: e(48_269) }).reasons.map((x) => x.code)).toContain('al.income_above');
  });
  it('A bis and A differ for 3 people (86 878 € vs 79 666 €)', () => {
    expect(run({ zone: 'A_bis', occupants: 3, referenceIncomeCents: e(86_878) }).eligible).toBe(true);
    expect(run({ zone: 'A', occupants: 3, referenceIncomeCents: e(86_878) }).eligible).toBe(false);
  });
  it('B2 and C share the same ceiling (32 530 € for 1 person)', () => {
    for (const zone of ['B2', 'C'] as const) {
      expect(run({ zone, occupants: 1, referenceIncomeCents: e(32_530) }).eligible).toBe(true);
      expect(run({ zone, occupants: 1, referenceIncomeCents: e(32_531) }).eligible).toBe(false);
    }
  });
  it('adds the per-person increment beyond 6 people (A, 8 people: 127 122 + 2 x 14 164 = 155 450 €)', () => {
    expect(run({ zone: 'A', occupants: 8, referenceIncomeCents: e(155_450) }).eligible).toBe(true);
    expect(run({ zone: 'A', occupants: 8, referenceIncomeCents: e(155_451) }).eligible).toBe(false);
  });
});

describe('Action Logement — conditions', () => {
  it('refuses a secondary home, an existing private dwelling, a non-employee and an owner', () => {
    expect(run({ usage: 'secondary' }).eligible).toBe(false);
    expect(run({ acquisition: 'existing' }).reasons.map((x) => x.code)).toContain('al.acquisition');
    expect(run({ privateEmployer10Plus: false }).eligible).toBe(false);
    expect(run({ noPropertyLast10Years: false }).eligible).toBe(false);
  });
  it('accepts construction (build) as well as new', () =>
    expect(run({ acquisition: 'build' }).eligible).toBe(true));
  it('never decides or invents an amount when inputs are missing', () => {
    for (const o of [
      { privateEmployer10Plus: undefined },
      { noPropertyLast10Years: undefined },
      { zone: null },
      { occupants: undefined },
      { referenceIncomeCents: undefined },
    ]) {
      const r = run(o);
      expect(r.eligible).toBeNull();
      expect(r.amount).toBeNull();
    }
  });
  it('is "à confirmer" before the ceilings took effect (2026-03-10) and always states the limited envelope', () => {
    expect(run({ date: '2026-03-09' }).eligible).toBeNull();
    expect(run().steps.map((s) => s.code)).toContain('al.step_envelope');
    expect(run().sources.length).toBeGreaterThan(0);
  });
});
