import { describe, expect, it } from 'vitest';
import { alerts, compareRows, type Alert } from './ratios';

describe('compareRows', () => {
  const debt = (value: number): Alert => ({ code: 'debt_ratio', value, limit: 35 });
  const term = (value: number): Alert => ({ code: 'duration', value, limit: 27 });
  const row = (years: number, creditCost: number, alerts: Alert[], shortfall = 0) => ({
    years,
    creditCost,
    alerts,
    shortfall,
  });
  const order = (rows: ReturnType<typeof row>[]) => [...rows].sort(compareRows).map((x) => x.years);
  it('viable plans first, and between two viable plans the one that costs the least', () => {
    expect(
      order([row(30, 300, []), row(20, 200, [debt(39)], 5), row(15, 100, []), row(10, 150, [])]),
    ).toEqual([15, 10, 30, 20]);
  });
  it('without any viable plan: smallest relative excess of the alerts, then least capital over the limit, then cost', () => {
    expect(
      order([
        row(10, 1, [debt(38.91)], 30_000),
        row(25, 3, [debt(36.47)], 9_000),
        row(30, 4, [term(30)], 0),
        row(20, 2, [debt(38.91)], 30_000),
      ]),
    ).toEqual([25, 30, 10, 20]);
  });
});

describe('alerts tolerance', () => {
  const lim = { maxDebtRatioPercent: 35, maxYears: 25 };
  it('flags a ratio over the limit, and ignores the part inside the tolerance', () => {
    expect(alerts(35.4, 20, lim).map((a) => a.code)).toEqual(['debt_ratio']);
    expect(alerts(35.4, 20, { ...lim, tolerance: 0.015 })).toEqual([]);
    expect(alerts(35.6, 20, { ...lim, tolerance: 0.015 }).map((a) => a.code)).toEqual(['debt_ratio']);
  });
});
