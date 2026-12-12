import { describe, expect, it } from 'vitest';
import { rankRows, type Alert } from './ratios';

describe('rankRows', () => {
  const debt = (value: number): Alert => ({ code: 'debt_ratio', value, limit: 35 });
  const term = (value: number): Alert => ({ code: 'duration', value, limit: 27 });
  const row = (years: number, creditCost: number, alerts: Alert[]) => ({ years, creditCost, alerts });
  it('puts viable durations first, shortest first', () => {
    const r = rankRows([row(30, 3, []), row(20, 2, [debt(39)]), row(15, 1, [])]);
    expect(r.map((x) => x.years)).toEqual([15, 30, 20]);
  });
  it('without any viable duration, ranks by the smallest relative excess (user case: 36.47 % at 25 y first)', () => {
    // 10-20 y: 38.91 %; 25 y: 36.47 %; 30 y: 35 % but 30 y > 27 y.
    const r = rankRows([
      row(10, 78770, [debt(38.91)]),
      row(20, 78770, [debt(38.91)]),
      row(25, 93672, [debt(36.47)]),
      row(30, 109215, [term(30)]),
    ]);
    expect(r.map((x) => x.years)).toEqual([25, 30, 10, 20]);
  });
  it('does not modify its input', () => {
    const rows = [row(30, 1, [term(30)]), row(10, 1, [])];
    rankRows(rows);
    expect(rows[0]!.years).toBe(30);
  });
});
