import { describe, expect, it } from 'vitest';
import { cents } from '../engine/cents';
import { evaluateActionLogementWorks, type ActionLogementWorksInput } from './actionLogementWorks';

const e = (n: number) => cents(n * 100);
const base: ActionLogementWorksInput = {
  usage: 'primary',
  privateEmployer10Plus: true,
  eligibleWorks: true,
  worksCents: e(15_000),
  date: '2026-12-11',
};
const run = (o: Partial<ActionLogementWorksInput> = {}) => evaluateActionLogementWorks({ ...base, ...o });
const step = (r: ReturnType<typeof run>, code: string) => r.steps.find((s) => s.code === code)!.params!;

// Golden cases: ceiling 10 000 €, 1,5 % fixed, up to 10 years (Action Logement directive and ANIL, read 2026-12-11).
describe('Action Logement works loan', () => {
  it('amount = min(works, 10 000 €)', () => {
    expect(run({ worksCents: e(15_000) }).amount).toBe(e(10_000));
    expect(run({ worksCents: e(6_000) }).amount).toBe(e(6_000));
    expect(run({ worksCents: e(10_000) }).amount).toBe(e(10_000));
    expect(run({ worksCents: cents(1_000_001) }).amount).toBe(e(10_000));
    expect(run({ worksCents: cents(1) }).amount).toBe(1);
  });
  it('official example: 10 000 € over 120 months at 1,5 % = 89,79 € a month (hand-checked in the research report)', () => {
    expect(step(run(), 'alw.step_loan').monthly).toBe(89.79);
  });
  it('shorter durations: 5 years -> 10 000 € at 1,5 % = 173,10 € (173,0989 recomputed with Python Decimal); capped at 10 years', () => {
    expect(step(run({ years: 5 }), 'alw.step_loan').monthly).toBe(173.1);
    expect(step(run({ years: 15 }), 'alw.step_loan').years).toBe(10);
  });
  it('is paid after the works', () => expect(run().paidAt).toBe('after_works'));
  it('refuses a non-main residence, a non-eligible employer and non-eligible works', () => {
    expect(run({ usage: 'rental' }).eligible).toBe(false);
    expect(run({ privateEmployer10Plus: false }).eligible).toBe(false);
    expect(run({ eligibleWorks: false }).eligible).toBe(false);
  });
  it('never invents an amount when information is missing', () => {
    for (const o of [{ privateEmployer10Plus: undefined }, { eligibleWorks: undefined }]) {
      const r = run(o);
      expect(r.eligible).toBeNull();
      expect(r.eligible === null && r.amount === null).toBe(true);
    }
  });
  it('is not applicable (not "to check") when the project has no works', () => {
    const r = run({ worksCents: cents(0), eligibleWorks: undefined });
    expect(r.eligible).toBe(false);
    expect(r.reasons.map((x) => x.code)).toEqual(['alw.no_works']);
  });
  it('is "à confirmer" before the directive applies (2025-11-20)', () => {
    expect(run({ date: '2025-11-19' }).eligible).toBeNull();
    expect(run({ date: '2025-11-20' }).eligible).toBe(true);
  });
});
