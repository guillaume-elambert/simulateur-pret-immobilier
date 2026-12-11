import { describe, expect, it } from 'vitest';
import { usuryLimitPercent } from './usury';

describe('usury ceiling (Banque de France, 4th quarter 2026)', () => {
  it('picks the category from the loan duration, boundaries included', () => {
    const at = (y: number) => usuryLimitPercent('2026-12-11', y);
    expect([at(5), at(9.99), at(10), at(19.99), at(20), at(25)]).toEqual([4.09, 4.09, 4.68, 4.68, 5.4, 5.4]);
  });
  it('applies on the whole quarter and is undecided outside it', () => {
    expect(usuryLimitPercent('2026-10-01', 20)).toBe(5.4);
    expect(usuryLimitPercent('2026-12-31', 20)).toBe(5.4);
    expect(usuryLimitPercent('2026-09-30', 20)).toBeNull();
    expect(usuryLimitPercent('2027-01-01', 20)).toBeNull();
  });
});
