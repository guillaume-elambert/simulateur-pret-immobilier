import { describe, expect, it } from 'vitest';
import { amortize } from '../engine/amortization';
import { cents } from '../engine/cents';
import { evaluatePel, type PelInput } from './pel';

const e = (n: number) => cents(n * 100);
const base: PelInput = {
  usage: 'primary',
  openedOn: '2026-03-01',
  rightsCents: e(2_000),
  years: 15,
  planTermReached: true,
  date: '2026-12-11',
};
const run = (o: Partial<PelInput> = {}) => evaluatePel({ ...base, ...o });
const step = (r: ReturnType<typeof run>, code: string) => r.steps.find((s) => s.code === code)!.params!;

// Golden cases recomputed independently in Python Decimal: largest capital (in cents) whose per-instalment-rounded
// schedule has total interest <= rights x 2,5.
describe('PEL loan — amount whose interest equals 2,5 x the loan rights', () => {
  const cases: [string, number, number, number, number, number][] = [
    ['2026-03-01', 2_000, 15, 1_919_871, 134.44, 3.2],
    ['2026-03-01', 2_000, 10, 2_943_942, 287, 3.2],
    ['2025-06-15', 1_500, 12, 1_987_930, 164.09, 2.95],
    ['2020-01-01', 500, 2, 5_416_500, 2308.96, 2.2],
    ['2026-03-01', 9_000, 15, 8_639_419, 604.97, 3.2],
  ];
  it.each(cases)(
    'plan opened %s, rights %d €, %d years -> %d cents',
    (openedOn, rights, years, amount, monthly, rate) => {
      const r = run({ openedOn, rightsCents: e(rights), years });
      expect(r.eligible).toBe(true);
      expect(r.amount).toBe(amount);
      expect(step(r, 'pel.step_loan').monthly).toBe(monthly);
      expect(r.loan).toEqual({ years, deferralYears: 0, annualRatePercent: rate });
    },
  );
  it('caps the amount at 92 000 €', () => {
    const r = run({ rightsCents: e(20_000) });
    expect(r.amount).toBe(9_200_000);
    expect(step(r, 'pel.step_amount').uncapped).toBeGreaterThan(92_000);
  });
  it('applies the rate of the opening period (boundaries inclusive)', () => {
    const rate = (openedOn: string) => run({ openedOn }).loan?.annualRatePercent;
    expect([
      rate('2026-01-01'),
      rate('2025-12-31'),
      rate('2025-01-01'),
      rate('2024-12-31'),
      rate('2024-01-01'),
      rate('2023-12-31'),
      rate('2023-01-01'),
      rate('2022-12-31'),
      rate('2016-08-01'),
      rate('2016-07-31'),
      rate('2016-02-01'),
      rate('2016-01-31'),
      rate('2015-02-01'),
      rate('2015-01-31'),
      rate('2011-03-01'),
      rate('2011-02-28'),
      rate('2003-08-01'),
    ]).toEqual([3.2, 2.95, 2.95, 3.45, 3.45, 3.2, 3.2, 2.2, 2.2, 2.7, 2.7, 3.2, 3.2, 4.2, 4.2, 4.2, 4.2]);
  });
});

describe('PEL loan — conditions', () => {
  it('refuses a secondary home, a plan not at term, and an out-of-range duration', () => {
    expect(run({ usage: 'secondary' }).eligible).toBe(false);
    expect(run({ planTermReached: false }).eligible).toBe(false);
    expect(run({ years: 1 }).eligible).toBe(false);
    expect(run({ years: 16 }).eligible).toBe(false);
    expect(run({ years: 2 }).eligible).toBe(true);
  });
  it('applies the 5 000 € minimum only to plans opened from 2011-03 to 2017-12', () => {
    expect(
      run({ openedOn: '2017-06-01', rightsCents: e(50), years: 15 }).reasons.map((x) => x.code),
    ).toContain('pel.minimum');
    expect(
      run({ openedOn: '2011-03-01', rightsCents: e(50), years: 15 }).reasons.map((x) => x.code),
    ).toContain('pel.minimum');
    expect(run({ openedOn: '2018-06-01', rightsCents: e(50), years: 15 }).eligible).toBe(true);
    expect(run({ openedOn: '2011-02-28', rightsCents: e(50), years: 15 }).eligible).toBe(true);
  });
  it('is undecided for a plan opened before 2003-08-01 (rate not encoded) and when data is missing', () => {
    expect(run({ openedOn: '2003-07-31' }).eligible).toBeNull();
    for (const o of [
      { openedOn: undefined },
      { rightsCents: undefined },
      { years: undefined },
      { planTermReached: undefined },
    ]) {
      const r = run(o);
      expect(r.eligible).toBeNull();
      expect(r.amount).toBeNull();
    }
  });
});

describe('PEL loan — the real interest of the schedule never exceeds 2,5 x the rights', () => {
  // Cases found by verif-calculs where the rounded schedule overshot the target by 1 to 7 cents.
  const cases: [string, number, number][] = [
    ['2024-06-01', 2_000, 7],
    ['2025-06-01', 2_000, 10],
    ['2026-03-01', 2_000, 15],
    ['2020-01-01', 1_234, 9],
  ];
  it.each(cases)('plan opened %s, rights %d €, %d years', (openedOn, rights, years) => {
    const r = run({ openedOn, rightsCents: e(rights), years });
    const rate = r.loan!.annualRatePercent!;
    const a = amortize({ principal: r.amount!, months: years * 12, annualRatePercent: rate });
    expect(a.totalInterest).toBeLessThanOrEqual(rights * 100 * 2.5);
    // the capital is the exact value (floored) or, only when the rounded schedule overshoots, a few cents below it
    const exact = Math.round(Number(step(r, 'pel.step_amount').uncapped) * 100);
    expect(exact - r.amount!).toBeGreaterThanOrEqual(0);
    expect(exact - r.amount!).toBeLessThanOrEqual(30);
  });
});
