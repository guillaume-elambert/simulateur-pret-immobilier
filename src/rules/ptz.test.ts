import { describe, expect, it } from 'vitest';
import { cents } from '../engine/cents';
import { evaluatePtz, type PtzInput } from './ptz';

const base: PtzInput = {
  usage: 'primary',
  acquisition: 'new',
  propertyType: 'apartment',
  zone: 'B1',
  occupants: 2,
  referenceIncomeCents: cents(4_000_000),
  firstTimeBuyer: true,
  priceCents: cents(25_000_000),
  worksCents: cents(0),
  date: '2026-12-11',
};
const run = (o: Partial<PtzInput> = {}) => evaluatePtz({ ...base, ...o });
const e = (n: number) => cents(n * 100);

// Golden cases: hand calculations from the published tables (Service-Public F10871 / ANIL / JO 2024-04-01, read 2026-12-11).
describe('PTZ 2025 — golden cases', () => {
  it('new apartment, B1, 2 people, RFR 40 000 €, price 250 000 €: tranche 3, 40 % of the 202 500 € ceiling = 81 000 €', () => {
    // retained income 40 000 € (> 250 000/9 = 27 778 €); / 1,5 = 26 667 € -> B1 tranche 3 (<= 30 000 €)
    const r = run();
    expect(r.eligible).toBe(true);
    expect(r.amount).toBe(8_100_000);
    expect(r.loan).toEqual({ years: 15, deferralYears: 2 });
  });
  it('new house, A, 4 people, RFR 60 000 €, price 350 000 €: tranche 2, 20 % of the 315 000 € ceiling = 63 000 €', () => {
    // 60 000 / 2,1 = 28 571 € -> A tranche 2 (<= 31 000 €); individual house quota 20 %
    const r = run({
      zone: 'A',
      propertyType: 'house',
      occupants: 4,
      referenceIncomeCents: e(60_000),
      priceCents: e(350_000),
    });
    expect(r.amount).toBe(6_300_000);
    expect(r.loan).toEqual({ years: 20, deferralYears: 8 });
  });
  it('existing dwelling with works, C, 3 people, RFR 30 000 €: tranche 2, 40 % of the 180 000 € ceiling = 72 000 €', () => {
    // works 50 000 / 200 000 = 25 % (limit, accepted); 30 000 / 1,8 = 16 667 € -> C tranche 2 (<= 19 500 €)
    const r = run({
      acquisition: 'existing',
      zone: 'C',
      occupants: 3,
      referenceIncomeCents: e(30_000),
      priceCents: e(150_000),
      worksCents: e(50_000),
      dpeAfterWorks: 'D',
    });
    expect(r.eligible).toBe(true);
    expect(r.amount).toBe(7_200_000);
  });
});

describe('PTZ 2025 — income limits (inclusive)', () => {
  const one = { zone: 'B1' as const, occupants: 1, priceCents: e(100_000) };
  it('exactly on the tranche 4 limit is accepted (<=): 20 % of 100 000 € = 20 000 €, no deferral', () => {
    const r = run({ ...one, referenceIncomeCents: e(34_500) });
    expect(r.amount).toBe(2_000_000);
    expect(r.loan).toEqual({ years: 10, deferralYears: 0 });
  });
  it('one euro above is refused', () => {
    const r = run({ ...one, referenceIncomeCents: e(34_501) });
    expect(r.eligible).toBe(false);
    expect(r.amount).toBe(0);
    expect(r.reasons.map((x) => x.code)).toContain('ptz.income_above');
  });
  it('uses cost / 9 when it exceeds the declared income', () => {
    expect(
      run({ zone: 'A_bis', occupants: 1, referenceIncomeCents: e(0), priceCents: e(450_000) }).eligible,
    ).toBe(false); // 50 000 € > 49 000 €
    expect(
      run({ zone: 'A_bis', occupants: 1, referenceIncomeCents: e(0), priceCents: e(441_000) }).amount,
    ).toBe(3_000_000); // 49 000 € -> T4, 20 % of 150 000 €
  });
  it('caps the household size at 8 (coefficient 3,3) and the cost ceiling at 5 people', () => {
    // price 450 000 € -> cost/9 = 50 000 € < RFR 90 000 € ; 90 000 / 3,3 = 27 273 € -> C tranche 4 (<= 28 500 €)
    const r = run({ zone: 'C', occupants: 9, referenceIncomeCents: e(90_000), priceCents: e(450_000) });
    expect(r.eligible).toBe(true);
    expect(r.amount).toBe(4_800_000); // 20 % of the 240 000 € ceiling (5+ people, zone C)
  });
});

describe('PTZ 2025 — eligibility conditions', () => {
  it('refuses a secondary residence and a non first-time buyer', () => {
    expect(run({ usage: 'secondary' }).eligible).toBe(false);
    expect(run({ firstTimeBuyer: false }).reasons.map((x) => x.code)).toContain('ptz.not_first_time');
  });
  it('existing dwelling: refused in B1, refused under 25 % of works, refused with DPE E', () => {
    const ex = {
      acquisition: 'existing' as const,
      zone: 'C' as const,
      priceCents: e(150_000),
      worksCents: e(50_000),
      dpeAfterWorks: 'D' as const,
      referenceIncomeCents: e(20_000),
      occupants: 2,
    };
    expect(run({ ...ex, zone: 'B1' }).reasons.map((x) => x.code)).toContain('ptz.existing_zone');
    expect(run({ ...ex, worksCents: e(49_000) }).reasons.map((x) => x.code)).toContain('ptz.works_share');
    expect(run({ ...ex, dpeAfterWorks: 'E' }).reasons.map((x) => x.code)).toContain('ptz.dpe');
  });
  it('never decides without the needed inputs, and never invents an amount', () => {
    for (const o of [
      { occupants: undefined },
      { referenceIncomeCents: undefined },
      { firstTimeBuyer: undefined },
      { zone: null },
    ]) {
      const r = run(o);
      expect(r.eligible).toBeNull();
      expect(r.amount).toBeNull();
      expect(r.reasons.length).toBeGreaterThan(0);
    }
    expect(
      run({ acquisition: 'existing', zone: 'C', worksCents: e(100_000), dpeAfterWorks: undefined }).eligible,
    ).toBeNull();
  });
  it('is "à confirmer" outside the validity of the rule (offers 2025-04-01 → 2027-12-31)', () => {
    expect(run({ date: '2028-01-01' }).eligible).toBeNull();
    expect(run({ date: '2025-03-31' }).eligible).toBeNull();
    expect(run({ date: '2027-12-31' }).eligible).toBe(true);
  });
  it('carries its sources and an explicit non-cap step', () => {
    const r = run();
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.steps.map((s) => s.code)).toContain('ptz.step_not_capped');
  });
});
