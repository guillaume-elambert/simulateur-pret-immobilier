import { describe, expect, it } from 'vitest';
import type { SimulationInput } from '../../domain/simulation';
import { computeSimulation } from '../../engine/compute';
import { compareRows } from '../../engine/ratios';
import { buildDecisions } from './decisions';

const sim: SimulationInput = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 't',
  usage: 'primary',
  communeInsee: '33063',
  propertyType: 'apartment',
  acquisition: 'existing',
  priceCents: 25_000_000,
  worksCents: 0,
  contributionCents: 3_000_000,
  netMonthlyIncomeCents: 450_000,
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
  comparedYears: [10, 20],
};

// The translation function returns the key and its parameters: the decisions are checked, not their wording.
const t = ((key: string, p?: Record<string, unknown>) => (p ? `${key} ${JSON.stringify(p)}` : key)) as never;
const run = (over: Partial<SimulationInput> = {}) => {
  const c = computeSimulation({ ...sim, ...over }, '2026-12-11', { zone: 'B1' });
  const shown = [...c.rows].sort(compareRows)[0]!;
  return buildDecisions({
    t,
    eur: (v) => String(v / 100),
    num: String,
    sim: { ...sim, ...over },
    c,
    rows: c.rows,
    shown,
    isBest: true,
    alts: [],
    alertText: (a) => a.code,
    deferralText: (w) => String(w.kind),
    pelAutoYears: null,
    alAutoYears: null,
  });
};

describe('buildDecisions', () => {
  it('starts with the term, with the shorter terms set aside when they break a limit', () => {
    const d = run();
    expect(d[0]!.id).toBe('term');
    expect(d[0]!.target).toBe('durations');
    // 10 years: the payment is far above 35 % of 4 500 € — it is set aside, the 20-year plan is kept.
    expect(d[0]!.text).toContain('decision.termBest');
    expect(d[0]!.detail).toContain('decision.termOthers');
  });
  it('gives every decision a unique id, a tone and a place to change it', () => {
    const d = run({
      bankDeferral: { delayMonths: 12, kind: 'partial', months: 12, currentChargesCents: 50_000 },
    });
    expect(new Set(d.map((x) => x.id)).size).toBe(d.length);
    expect(d.every((x) => ['kept', 'left', 'warn', 'info'].includes(x.tone))).toBe(true);
    const deferral = d.find((x) => x.id === 'deferral')!;
    expect(deferral.target).toBe('deferrals');
    expect(deferral.text).toContain('decision.deferralManual');
    expect(d.some((x) => x.id === 'tolerance')).toBe(true);
  });
  it('says no deferral was kept when the loans start early but none is deferred', () => {
    const d = run({
      bankDeferral: { delayMonths: 12, items: { '22222222-2222-4222-8222-222222222222': { kind: 'none' } } },
    });
    expect(d.find((x) => x.id === 'deferral')!.text).toContain('decision.deferralNoneAuto');
  });
});
