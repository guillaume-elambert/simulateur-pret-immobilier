import { describe, expect, it } from 'vitest';
import { cents } from '../engine/cents';
import { financingHints, guaranteeAmount, guaranteeEstimate } from './financingCosts';

const e = (n: number) => cents(n * 100);

// Hand calculations: amount = capital x rate (half-up to the cent).
describe('guarantee estimate', () => {
  it('uses the indicative rates by kind and flags them as secondary', () => {
    expect(guaranteeEstimate('caution', '2026-12-11')).toMatchObject({
      ratePercent: 0.6,
      confidence: 'secondary',
    });
    expect(guaranteeEstimate('ppd', '2026-12-11').ratePercent).toBe(0.5);
    expect(guaranteeEstimate('hypotheque', '2026-12-11').ratePercent).toBe(1.5);
    expect(guaranteeEstimate('caution', '2026-12-11').sources.length).toBeGreaterThan(0);
  });
  it('"none" costs nothing on any date; a dated rule is "à confirmer" (null) before its first verification', () => {
    expect(guaranteeEstimate('none', '2020-01-01').ratePercent).toBe(0);
    expect(guaranteeEstimate('caution', '2026-12-10').ratePercent).toBeNull();
  });
  it('amount = capital x rate, half-up to the cent', () => {
    expect(guaranteeAmount(e(200_000), 0.6)).toBe(e(1_200));
    expect(guaranteeAmount(e(200_000), 0.5)).toBe(e(1_000));
    expect(guaranteeAmount(e(200_000), 1.5)).toBe(e(3_000));
    expect(guaranteeAmount(cents(123_457), 0.6)).toBe(741); // 740,742 -> 741
    expect(guaranteeAmount(cents(125), 0.6)).toBe(1); // 0,75 -> 1
    expect(guaranteeAmount(cents(0), 0.6)).toBe(0);
  });
  it('exposes market hints, never applied by itself', () => {
    expect(financingHints('2026-12-11')).toMatchObject({
      applicationFeeAverageCents: 189_968,
      brokerFlatMinCents: 150_000,
      brokerFlatMaxCents: 250_000,
    });
    expect(financingHints('2026-12-10')).toBeNull();
  });
});
